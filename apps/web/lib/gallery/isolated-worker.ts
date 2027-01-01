// Run only from the trusted local review operator, never from a route. The
// decoder owns no service client, member session, credentials or storage paths.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { prepareGalleryReview } from "./prepare-review.ts";
import { localGalleryProject } from "./resumable-upload.ts";
import {
  GALLERY_PROCESSING_MAX_MS, GALLERY_FULL_MAX_BYTES, GALLERY_THUMB_MAX_BYTES,
  GALLERY_FULL_MAX_EDGE, GALLERY_THUMB_MAX_EDGE, inspectGalleryInput, readBoundedGalleryBody,
} from "./media-policy.ts";
import type { processGalleryImage, ProcessedGalleryImage } from "./process-image.ts";

type Review = { enabled: boolean; project: string; serviceKey: string; sandbox: string };
type Image = Awaited<ReturnType<typeof processGalleryImage>>;

function valid(image: ProcessedGalleryImage, max: number, edge: number) {
  if (image?.mime_type !== "image/webp" || typeof image.base64 !== "string"
    || !Number.isSafeInteger(image.size_bytes) || image.size_bytes < 1 || image.size_bytes > max) return false;
  const bytes = Buffer.from(image.base64, "base64");
  const info = inspectGalleryInput(bytes);
  return info.mimeType === image.mime_type && bytes.length === image.size_bytes
    && info.width === image.width && info.height === image.height && Math.max(info.width, info.height) <= edge;
}

// The supplied name is an operator-owned, pre-provisioned sandbox. It must
// mount only the pinned decoder and dependencies read-only at /code/src.
// A watchdog inside its cgroup kills even a native decoder blocking the JS loop.
async function decode(sandbox: string, bytes: Uint8Array): Promise<Image> {
  const program = readFileSync(new URL("./decode-stdin.mjs", import.meta.url), "utf8");
  const child = spawn("docker", [
    "--context", "desktop-linux", "exec", "-i", "--workdir", "/code/src", sandbox,
    "timeout", "--signal=KILL", String(GALLERY_PROCESSING_MAX_MS / 1000),
    "node", "--experimental-strip-types", "--experimental-default-type=module", "--eval", program,
  ], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"], timeout: GALLERY_PROCESSING_MAX_MS + 3000 });
  const chunks: Buffer[] = [];
  let count = 0;
  const limit = 2 * (GALLERY_FULL_MAX_BYTES + GALLERY_THUMB_MAX_BYTES);
  const done = new Promise<boolean>((resolve) => {
    child.once("error", () => resolve(false));
    child.once("close", (code) => resolve(code === 0));
    child.stdin.on("error", () => resolve(false));
    child.stdout.on("data", (chunk: Buffer) => {
      count += chunk.length;
      if (count <= limit) chunks.push(chunk);
    });
  });
  child.stdin.end(bytes);
  if (!await done || count > limit) throw new Error("Decoder unavailable.");
  const image: Image = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!valid(image.full, GALLERY_FULL_MAX_BYTES, GALLERY_FULL_MAX_EDGE)
      || !valid(image.thumbnail, GALLERY_THUMB_MAX_BYTES, GALLERY_THUMB_MAX_EDGE)) {
    throw new Error("Invalid decoder response.");
  }
  return image;
}

// Storage can wrap a duplicate conflict in an HTTP 400. Recognize only the
// exact bounded error, and still require byte-for-byte readback before sealing.
export async function galleryWriteAcknowledged(response: Response, signal: AbortSignal) {
  if (response.status === 400 && response.headers.get("content-type")?.split(";")[0] === "application/json") {
    try {
      const bytes = await readBoundedGalleryBody(response, 1024, signal);
      const body = JSON.parse(new TextDecoder().decode(bytes));
      return body?.error === "Duplicate" && (body.statusCode === "409" || body.statusCode === 409);
    } catch {
      return false;
    }
  }
  await response.body?.cancel();
  return response.ok || response.status === 409;
}

export async function runIsolatedGalleryWorker(id: string, review: Review) {
  if (review.enabled !== true || !localGalleryProject(review.project) || !review.serviceKey
      || !/^mochirii-gallery-[a-z0-9-]{1,32}-worker$/.test(review.sandbox)) {
    throw new Error("Local gallery processing is disabled.");
  }
  const headers = { apikey: review.serviceKey, authorization: "Bearer " + review.serviceKey };
  const post = async (name: string, body: object) => {
    const response = await fetch(review.project + "/rest/v1/rpc/" + name, {
      headers: { ...headers, "content-type": "application/json" }, method: "POST",
      signal: AbortSignal.timeout(5000), body: JSON.stringify(body), redirect: "error", cache: "no-store",
    });
    if (!response.ok) throw new Error("Processing state not confirmed.");
    return response.json();
  };
  const bucket = review.project + "/storage/v1/object/member-gallery/";
  return prepareGalleryReview(id, {
    claim: async (lease) => {
      const media = await post("gallery_processor_lease", { ...lease, p_release: false });
      return media?.path ? media : null;
    },
    release: async (lease) => (await post("gallery_processor_lease", { ...lease, p_release: true }))?.released === true,
    seal: async (body) => (await post("gallery_seal_media", body)) === true,
    read: async (path, signal) => fetch(bucket + path, { signal, headers, redirect: "error", cache: "no-store" }),
    decode: (bytes) => decode(review.sandbox, bytes),
    put: async (path, payload, signal) => {
      const response = await fetch(bucket + path, {
        headers: { ...headers, "x-upsert": "false", "content-type": "image/webp", "cache-control": "0" },
        signal, body: Buffer.from(payload), method: "POST", redirect: "error", cache: "no-store",
      });
      if (!await galleryWriteAcknowledged(response, signal)) throw new Error("Derivative unavailable.");
    },
  });
}
