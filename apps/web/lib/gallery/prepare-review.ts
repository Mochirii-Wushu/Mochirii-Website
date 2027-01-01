// Trusted Node stage worker. Never bundle a service client in the browser or
// let the requesting member choose the source, derivatives, or authority.
import { createHash, randomUUID } from "node:crypto";
import { GALLERY_PROCESSING_MAX_MS, GALLERY_UUID, readBoundedGalleryBody, validateGalleryInputSize } from "./media-policy.ts";
import type { processGalleryImage } from "./process-image.ts";

type Claim = { path: string; bytes: number; digest: string; mime: string; version: string };
type Lease = { p_submission_id: string; p_lease: string };
type StageMedia = {
  decode: typeof processGalleryImage;
  claim: (args: Lease) => Promise<Claim | null>;
  read: (path: string, signal: AbortSignal) => Promise<Response>;
  put: (path: string, bytes: Uint8Array, signal: AbortSignal) => Promise<void>;
  seal: (args: Lease & {
    p_digest: string; p_version: string; p_display_digest: string; p_display_size: number;
    p_revision: string; p_thumbnail_size: number;
  }) => Promise<boolean>;
  release: (args: Lease) => Promise<boolean>;
};

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export async function prepareGalleryReview(id: string, stage: StageMedia) {
  if (!GALLERY_UUID.test(id)) throw new Error("Invalid submission.");
  const lease = { p_submission_id: id, p_lease: randomUUID() };
  const signal = AbortSignal.timeout(GALLERY_PROCESSING_MAX_MS);
  const source = await stage.claim(lease);
  if (!source) throw new Error("Preparation unavailable.");
  try {
    validateGalleryInputSize(source.bytes);
    const [owner, folder, filename, extra] = source.path.split("/");
    if (extra !== undefined || folder !== "tus-v1" || !GALLERY_UUID.test(owner) || filename !== id + "." + source.mime.slice(6)
      || !/^image\/(jpeg|png|webp)$/.test(source.mime) || !source.version || !/^[a-f0-9]{64}$/.test(source.digest)) {
      throw new Error("Original cannot be verified.");
    }
    const response = await stage.read(source.path, signal);
    if (response.status !== 200 || response.redirected || response.headers.get("content-type")?.split(";")[0] !== source.mime) {
      await response.body?.cancel();
      throw new Error("Original unavailable.");
    }
    const bytes = await readBoundedGalleryBody(response, source.bytes, signal);
    if (bytes.length !== source.bytes || digest(bytes) !== source.digest) throw new Error("Original has changed.");
    const image = await stage.decode(bytes, { signal });
    if (image.sourceMimeType !== source.mime || image.sourceSha256 !== source.digest) throw new Error("Image mismatch.");

    const full = Buffer.from(image.full.base64, "base64");
    const thumbnail = Buffer.from(image.thumbnail.base64, "base64");
    const display = digest(full);
    const revision = randomUUID();
    const store = async (path: string, payload: Buffer) => {
      signal.throwIfAborted();
      // Content-addressed full images may survive a lost response. The writer
      // never overwrites. Require an exact read-back before selecting a pair.
      await stage.put(path, payload, signal);
      const check = await stage.read(path, signal);
      if (check.status !== 200 || check.redirected || check.headers.get("content-type") !== "image/webp"
        || !payload.equals(await readBoundedGalleryBody(check, payload.length, signal))) {
        throw new Error("Derivative mismatch.");
      }
    };
    await store("_approved/images/" + id + "/" + display + ".webp", full);
    await store("_approved/thumbs/" + id + "/" + revision + ".webp", thumbnail);
    signal.throwIfAborted();
    if (!await stage.seal({
      ...lease, p_digest: source.digest, p_version: source.version,
      p_display_digest: display, p_display_size: full.length,
      p_revision: revision, p_thumbnail_size: thumbnail.length,
    })) throw new Error("Preparation is stale.");
    return { fullBytes: full.length, thumbnailBytes: thumbnail.length };
  } finally {
    // A lost admission or release requires operator reconciliation. Never
    // seize an old lease just because its diagnostic age elapsed.
    if (!await stage.release(lease)) throw new Error("Check processor ownership before retrying.");
  }
}
