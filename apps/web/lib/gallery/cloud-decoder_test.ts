import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { decodeGalleryRequest } from "./cloud-decoder.ts";

const project = "https://gallery.invalid";
const id = randomUUID();
const owner = randomUUID();
const path = owner + "/original.png";
const url = project + "/storage/v1/object/sign/member-gallery/" + path + "?token=fixture";
const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const request = (extra = {}, headers = {}) => new Request("https://site.invalid/api/gallery/prepare", {
  method: "POST", body: JSON.stringify({ submission_id: id, ...extra }),
  headers: { "content-type": "application/json", "x-gallery-lease": randomUUID(), ...headers },
});

test("the decoder never uses caller URLs, browser requests, disabled environments or client attestations", async () => {
  let hits = 0;
  const reject = async () => { hits++; return new Response(null, { status: 403 }); };
  for (const req of [
    request({ url }), request({ digest: "a" }), request({ submission_id: "invalid" }),
    request({}, { origin: project }), request({}, { "x-gallery-lease": "invalid" }),
    request({}, { "content-type": "text/plain" }),
  ]) {
    const res = await decodeGalleryRequest(req, project, reject);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  }
  assert.equal((await decodeGalleryRequest(request(), "", reject)).status, 404);
  assert.equal(hits, 0);
  assert.equal((await decodeGalleryRequest(request(), project, reject)).status, 404);
  assert.equal(hits, 1);
});

test("only exact leased Storage bytes can become metadata-free derivatives, including unsealed legacy rows", async () => {
  const image = await sharp({ create: { width: 950, height: 640, channels: 3, background: "#23634e" } })
    .withMetadata().png().toBuffer();
  const record = { url, owner, path, bytes: image.length, digest: sha(image), mime: "image/png", version: "v1" };
  const run = async (changes: object, downloads: number, raw = image, mime = "image/png") => {
    let hits = 0;
    const result = await decodeGalleryRequest(request(), project, async (source, options) => {
      assert.equal(options?.redirect, "error");
      assert.equal(options?.cache, "no-store");
      if (String(source) === project + "/functions/v1/prepare-gallery-display") {
        assert.deepEqual(JSON.parse(String(options?.body)), { submission_id: id });
        return Response.json({ ...record, ...changes });
      }
      hits++;
      assert.equal(String(source), url);
      return new Response(new Uint8Array(raw), { headers: { "content-type": mime } });
    });
    assert.equal(hits, downloads);
    return result;
  };
  for (const invalid of [
    { owner: id }, { path: "../original.png" }, { bytes: 52428801 }, { bytes: 0 }, { version: "" },
    { url: url.replace("gallery.invalid", "elsewhere.invalid") }, { url: url.replace(owner, id) },
    { url: url.split("?")[0] }, { url: url + "#fragment" }, { digest: "invalid" }, { mime: "image/gif" },
  ]) assert.equal((await run(invalid, 0)).status, 404);
  for (const invalid of [{ bytes: image.length + 1 }, { bytes: image.length - 1 }, { digest: "f".repeat(64) }]) {
    assert.equal((await run(invalid, 1)).status, 404);
  }
  assert.equal((await run({}, 1, image, "image/webp")).status, 404);
  const bad = image.subarray(0, 55);
  assert.equal((await run({ digest: sha(bad), bytes: bad.length }, 1, bad)).status, 404);
  for (const digest of [null, record.digest]) {
    const result = await run({ digest }, 1);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("x-source-digest"), record.digest);
    const split = Number(result.headers.get("x-display-size"));
    const bytes = Buffer.from(await result.arrayBuffer());
    assert(split > 0 && split <= 3145728 && bytes.length - split <= 81920);
    for (const part of [bytes.subarray(0, split), bytes.subarray(split)]) {
      const meta = await sharp(part).metadata();
      assert.equal(meta.format, "webp");
      assert(!meta.exif && !meta.icc && !meta.xmp);
    }
  }
});
