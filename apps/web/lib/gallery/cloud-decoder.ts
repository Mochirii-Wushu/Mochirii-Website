import { createHash } from "node:crypto";
import { GALLERY_UUID, readBoundedGalleryBody, validateGalleryInputSize } from "./media-policy.ts";
import { processGalleryImage } from "./process-image.ts";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const denied = () => new Response(null, { status: 404, headers });
const sha = /^[a-f0-9]{64}$/;
const leasePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
let decoding = false;

// Only the Edge function can acquire a lease. Exchange it once, on the fixed
// project, for a short-lived read of one private object. No user URLs or keys.
export async function decodeGalleryRequest(request: Request, project: string, transport = fetch) {
  const lease = request.headers.get("x-gallery-lease") ?? "";
  if (!project || request.method !== "POST" || !leasePattern.test(lease) || request.headers.has("origin")
    || request.headers.get("content-type") !== "application/json") return denied();

  const signal = AbortSignal.timeout(35_000);
  try {
    const body = JSON.parse(new TextDecoder().decode(await readBoundedGalleryBody(request, 96, signal)));
    if (typeof body?.submission_id !== "string" || !GALLERY_UUID.test(body.submission_id)
      || Object.keys(body).length !== 1) return denied();
    const exchange = await transport(project + "/functions/v1/prepare-gallery-display", {
      method: "POST", signal, cache: "no-store", redirect: "error",
      headers: { "content-type": "application/json", "x-gallery-lease": lease }, body: JSON.stringify(body),
    });
    if (exchange.status !== 200 || exchange.redirected) {
      await exchange.body?.cancel();
      return denied();
    }
    const source = JSON.parse(new TextDecoder().decode(await readBoundedGalleryBody(exchange, 4096, signal)));
    if (typeof source.path !== "string" || !GALLERY_UUID.test(source.owner)
      || !/^image\/(jpeg|png|webp)$/.test(source.mime)
      || !source.version || (source.digest !== null && !sha.test(source.digest))) return denied();
    validateGalleryInputSize(source.bytes);
    const [owner, file, extra] = source.path.split("/");
    if (owner !== source.owner || extra !== undefined || !/^[a-zA-Z0-9_-]{1,160}\.(?:jpe?g|png|webp)$/i.test(file)) return denied();
    const url = new URL(source.url);
    if (url.origin !== project || url.username || url.password || url.hash || !url.searchParams.get("token")
      || url.pathname !== "/storage/v1/object/sign/member-gallery/" + source.path) return denied();

    if (decoding) return new Response(null, { status: 503, headers });
    decoding = true;
    try {
      const original = await transport(url, { signal, cache: "no-store", redirect: "error" });
      if (original.status !== 200 || original.redirected || original.headers.get("content-type")?.split(";")[0] !== source.mime) {
        await original.body?.cancel();
        return denied();
      }
      const bytes = await readBoundedGalleryBody(original, source.bytes, signal);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (bytes.length !== source.bytes || (source.digest && digest !== source.digest)) return denied();
      const image = await processGalleryImage(bytes, { signal });
      if (image.sourceSha256 !== digest || image.sourceMimeType !== source.mime) return denied();
      // Only bounded, re-encoded derivatives return to the calling Edge worker.
      const full = Buffer.from(image.full.base64, "base64");
      const thumbnail = Buffer.from(image.thumbnail.base64, "base64");
      return new Response(new Uint8Array(Buffer.concat([full, thumbnail])), {
        headers: { ...headers, "Content-Type": "application/octet-stream", "x-display-size": String(full.length),
          "x-source-digest": digest },
      });
    } finally {
      decoding = false;
    }
  } catch {
    return denied();
  }
}
