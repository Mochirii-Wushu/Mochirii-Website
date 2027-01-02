import { SITE_ORIGIN } from "@/lib/public-urls";
import { galleryChoices, galleryPlatforms, inspectGalleryFile, type GalleryPlatform } from "./gallery-consent";
import { invokeEdgeFunction, requireBrowserSupabaseClient } from "./client";
import {
  ACCEPTED_IMAGE_TYPES,
  INSTAGRAM_WEBSITE_OPT_IN_COPY_VERSION,
  MAX_UPLOAD_BYTES,
  MEMBER_GALLERY_BUCKET,
  SUPABASE_PUBLISHABLE_KEY,
  SUBMISSION_FIELDS,
  SUPABASE_PROJECT_REF,
  SUPABASE_URL,
} from "./config";
import { getCurrentSession, requireAuth } from "./auth";
import { localGalleryProject, type GalleryTransfer } from "../gallery/resumable-upload";
import { requireActiveMember } from "./profile";
import {
  failedResult,
  okResult,
  type GallerySubmission,
  type GallerySubmissionMetadata,
} from "./types";

const acceptedTypes = new Set<string>(ACCEPTED_IMAGE_TYPES);

function fieldLabel(key: string) {
  return key.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

function isolatedFromLiveStorage() {
  const backend = new URL(SUPABASE_URL);
  return backend.hostname !== SUPABASE_PROJECT_REF + ".supabase.co" || window.location.origin === SITE_ORIGIN;
}

export function validateGalleryFile(file: File | null | undefined) {
  if (!file) throw new Error("Choose an image file before uploading.");
  if (!acceptedTypes.has(file.type)) throw new Error("Upload a JPEG, PNG, or WebP image.");
  if (file.size <= 0) throw new Error("The selected file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Images must be 50 MiB or smaller.");
}

export function cleanSubmissionMetadata(metadata: GallerySubmissionMetadata = {}) {
  const clean: Record<string, string> = {};

  Object.entries(SUBMISSION_FIELDS).forEach(([key, max]) => {
    const value = String(metadata[key as keyof GallerySubmissionMetadata] ?? "").trim();
    if (!value) return;
    if (value.length > max) throw new Error(`${fieldLabel(key)} must be ${max} characters or fewer.`);
    clean[key] = value;
  });

  return clean as Pick<GallerySubmissionMetadata, keyof typeof SUBMISSION_FIELDS>;
}

export function stagedGalleryUpload() {
  return process.env.NEXT_PUBLIC_GALLERY_STAGE === "true"
    && typeof window !== "undefined" && localGalleryProject(SUPABASE_URL)
    && window.location.hostname === new URL(SUPABASE_URL).hostname;
}

export async function prepareGalleryDisplay(id: string) {
  if (!isolatedFromLiveStorage()) return failedResult("Preparation is unavailable in this preview.");
  return invokeEdgeFunction<{ ready: boolean }>("prepare-gallery-display", { submission_id: id });
}

export async function uploadMemberGalleryImage(
  file: File | null, metadata: GallerySubmissionMetadata, transfer: GalleryTransfer,
  signal: AbortSignal, progress: (percent: number) => void,
) {
  const { owner, id } = transfer;
  try {
    if (!isolatedFromLiveStorage()) return failedResult("Image uploads are unavailable in this preview.");
    if (!file) return failedResult("Choose an image file before uploading.");
    const details = await prepareGalleryImage(file, metadata);
    const access = await requireActiveMember({ refresh: true });
    if (!owner || !access.ok || access.data?.user?.id !== owner || access.data.profile?.id !== owner) {
      return failedResult("Check your sign-in and membership before submitting.");
    }

    const client = requireBrowserSupabaseClient();
    if (stagedGalleryUpload()) {
      const { uploadGalleryOriginal } = await import("../gallery/resumable-upload");
      signal.throwIfAborted();
      const reservation = { p_upload_id: id, p_owner: owner };
      const { data, error } = await client.rpc("gallery_reserve_upload", {
        ...reservation, p_size_bytes: file.size, p_mime_type: file.type, p_digest: details.content_sha256,
      }).abortSignal(signal);
      if (error || !data?.ok || data.upload_id !== id) {
        return failedResult("This upload could not start. Check your membership and pending submissions.");
      }
      if (data.state === "reserved") {
        await uploadGalleryOriginal(file, transfer, {
          project: SUPABASE_URL, publicKey: SUPABASE_PUBLISHABLE_KEY, signal, progress,
          session: async () => {
            const session = (await getCurrentSession()).data?.session;
            return session ? { owner: session.user.id, token: session.access_token } : null;
          },
        });
      } else if (data.state !== "stored" && data.state !== "submitted") {
        return failedResult(unconfirmed);
      }
      signal.throwIfAborted();
      const result = await client.rpc("gallery_complete_upload", {
        ...reservation, p_metadata: { ...details, gallery_permission: true },
      }).abortSignal(signal);
      if (result.error || result.data?.submission_id !== id) {
        return failedResult(result.error?.code === "23505"
          ? "This image is already awaiting review. Check My Submissions."
          : unconfirmed);
      }
      return okResult(null, "Image submitted for moderation.");
    }

    const bucket = client.storage.from(MEMBER_GALLERY_BUCKET);
    const extension = file.type.slice(6);
    const storagePath = owner + "/" + crypto.randomUUID() + "." + extension;
    // An anonymous Blob keeps the local filename out of multipart uploads.
    const { error: uploadError } = await bucket.upload(storagePath, file.slice(0, file.size, file.type), {
      cacheControl: "0",
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) return failedResult("The image could not be uploaded. Check your connection and try again.");

    const { data, error, status } = await client.from("gallery_submissions").insert({
      user_id: owner,
      storage_bucket: MEMBER_GALLERY_BUCKET,
      storage_path: storagePath,
      original_filename: "gallery-image." + extension,
      mime_type: file.type,
      size_bytes: file.size,
      ...details,
    }).select("id").single();
    if (error) {
      // A transport failure can hide a committed insert. Never remove a source
      // that might now belong to a submission or retry a submission implicitly.
      if (!status || status < 400 || status >= 500 || status === 408) return failedResult(unconfirmed);
      const removed = await bucket.remove([storagePath]).catch(() => null);
      if (!removed || removed.error) return failedResult("The image was not submitted. Ask a moderator to check the private upload.");
      return failedResult(error.code === "23505"
        ? "This image is already awaiting review. Check My Submissions."
        : "The image could not be submitted. Check your membership and image details.");
    }
    // A failed or interrupted preparation must not repeat a committed insert.
    // A moderator can retry the same private row from the review queue.
    if (data?.id) await prepareGalleryDisplay(data.id).catch(() => null);
    return okResult(null, "Image submitted for moderation.");
  } catch (error) {
    if (signal.aborted) return failedResult("Upload paused. Check My Submissions before resuming with the same image.");
    return failedResult(error instanceof ImageInputError ? error.message : unconfirmed);
  }
}

const unconfirmed = "Submission could not be confirmed. Check My Submissions before trying again.";
class ImageInputError extends Error {}

async function prepareGalleryImage(file: File, metadata: GallerySubmissionMetadata) {
  try {
    validateGalleryFile(file);
    const fields = cleanSubmissionMetadata(metadata);
    if (!fields.title) throw new Error("Describe the image in the title.");
    const choices = galleryChoices(metadata);
    if (!stagedGalleryUpload()) return { ...fields, ...choices, content_sha256: await inspectGalleryFile(file) };
    // Check dimensions and animation before the browser decodes untrusted media.
    const { inspectGalleryInput } = await import("../gallery/media-policy");
    const bytes = await file.arrayBuffer();
    try {
      if (inspectGalleryInput(new Uint8Array(bytes)).mimeType !== file.type) throw new Error();
    } catch {
      throw new Error("Choose a still image up to 40 megapixels and 16,384 pixels on each side.");
    }
    return { ...fields, ...choices, content_sha256: await inspectGalleryFile(file, bytes) };
  } catch (error) {
    throw new ImageInputError(error instanceof Error && !(error instanceof DOMException)
      ? error.message : "Choose a readable image and try again.");
  }
}

export async function withdrawGalleryConsent(id: string, platform: GalleryPlatform) {
  const unavailable = "The change could not be confirmed. Refresh your submissions and check again.";
  try {
    if (!isolatedFromLiveStorage()) return failedResult("Changes are unavailable in this preview.");
    if (!Object.hasOwn(galleryPlatforms, platform)) return failedResult(unavailable);
    const { data, error } = await requireBrowserSupabaseClient().rpc("withdraw_gallery_consent", {
      p_submission_id: id,
      p_platform: platform,
    });
    if (error || !["withdrawn", "already-withdrawn", "takedown-review"].includes(data?.status)) {
      return failedResult(unavailable);
    }
    return okResult(data.status, data.status === "takedown-review"
      ? "Permission withdrawn. A moderator must check whether a post needs removal."
      : "Sharing permission withdrawn for " + galleryPlatforms[platform] + ".");
  } catch {
    return failedResult(unavailable);
  }
}

export async function listMyGallerySubmissions() {
  try {
    const client = requireBrowserSupabaseClient();
    const auth = await requireAuth();
    if (!auth.ok || !auth.data?.user) return failedResult<GallerySubmission[]>("Sign in to see your submissions.");

    const owner = auth.data.user.id;
    const fields = "id,original_filename,mime_type,size_bytes,title,caption,category,status,rejection_reason,reviewed_at,created_at,updated_at,submission_source,instagram_opt_in,instagram_opt_in_at,instagram_opt_in_source,instagram_opt_in_copy_version";
    const read = (columns: string) => client.from("gallery_submissions").select(columns)
      .eq("user_id", owner).order("created_at", { ascending: false });
    let result = await read(fields + ",facebook_opt_in,tiktok_opt_in,gallery_credit_alias");
    // A pre-migration backend can still show previous website and Instagram choices.
    // Never retry a failed write with fewer permission fields.
    if (result.error?.code === "42703") result = await read(fields);
    const { data, error } = result;
    if (error) return failedResult<GallerySubmission[]>("Your submissions could not be loaded.");
    const rows = (Array.isArray(data) ? data : []) as unknown as GallerySubmission[];
    // Instagram-only permissions never imply consent for another destination.
    return okResult(rows.map((row) => row.instagram_opt_in_copy_version === INSTAGRAM_WEBSITE_OPT_IN_COPY_VERSION
      ? { ...row, facebook_opt_in: false, tiktok_opt_in: false }
      : row));
  } catch {
    return failedResult<GallerySubmission[]>("Your submissions could not be loaded.");
  }
}

// Never create a shareable storage URL. Both the row and object use the
// current member session under their own RLS policies.
export async function readOwnSubmission(id: string, signal: AbortSignal) {
  if (!isolatedFromLiveStorage()) throw new Error();
  const { GALLERY_UUID, inspectGalleryInput, validateGalleryInputSize } = await import("../gallery/media-policy");
  if (!GALLERY_UUID.test(id)) throw new Error();
  const auth = await requireAuth();
  const owner = auth.ok && auth.data?.user.id;
  if (!owner || !GALLERY_UUID.test(owner)) throw new Error();
  const client = requireBrowserSupabaseClient();
  const { data: row, error } = await client.from("gallery_submissions")
    .select("storage_path,size_bytes,mime_type")
    .eq("id", id).eq("user_id", owner).eq("storage_bucket", MEMBER_GALLERY_BUCKET)
    .abortSignal(signal).single();
  if (error || !row || !acceptedTypes.has(row.mime_type)) throw new Error();
  const path = String(row.storage_path);
  if (!path.startsWith(owner + "/") || !/^(?:tus-v1\/)?[a-z0-9_-]{1,128}\.(?:jpe?g|webp|png)$/i.test(path.slice(owner.length + 1))) throw new Error();
  validateGalleryInputSize(row.size_bytes);
  const { data, error: downloadError } = await client.storage.from(MEMBER_GALLERY_BUCKET)
    .download(path, {}, { signal, cache: "no-store" });
  if (downloadError || !data || data.size !== row.size_bytes || data.type !== row.mime_type) throw new Error();
  const meta = inspectGalleryInput(new Uint8Array(await data.arrayBuffer()));
  if (meta.mimeType !== row.mime_type || signal.aborted) throw new Error();
  const session = await getCurrentSession();
  if (session.data?.session?.user.id !== owner) throw new Error();
  return data;
}
