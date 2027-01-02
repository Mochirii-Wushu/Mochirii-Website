import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { galleryWriteAcknowledged, runIsolatedGalleryWorker } from "./isolated-worker.ts";
import { processGalleryImage } from "./process-image.ts";
import { prepareGalleryReview } from "./prepare-review.ts";

const id = randomUUID();

async function fixture() {
  const source = await sharp({ create: { width: 840, height: 460, channels: 3, background: "#23634e" } }).png().toBuffer();
  const record = { path: randomUUID() + "/tus-v1/" + id + ".png", mime: "image/png", bytes: source.byteLength,
    version: "one", digest: createHash("sha256").update(source).digest("hex") };
  const objects = new Map<string, Uint8Array>([[record.path, source]]);
  const calls: string[] = [];
  let lease = "";
  const stage: Parameters<typeof prepareGalleryReview>[1] = {
    decode: processGalleryImage,
    claim: async (input) => {
      lease = input.p_lease;
      calls.push("claim");
      return record;
    },
    read: async (path) => new Response(Uint8Array.from(objects.get(path)!), {
      headers: { "Content-Type": path === record.path ? record.mime : "image/webp" },
    }),
    put: async (path, bytes) => {
      assert(!objects.has(path));
      objects.set(path, bytes);
      calls.push("put");
    },
    seal: async (args) => {
      assert.equal(args.p_lease, lease);
      assert.equal(args.p_submission_id, id);
      assert.equal(args.p_digest, record.digest);
      assert.equal(args.p_version, record.version);
      assert(objects.has("_approved/thumbs/" + id + "/" + args.p_revision + ".webp"));
      assert(objects.has("_approved/images/" + id + "/" + args.p_display_digest + ".webp"));
      calls.push("seal");
      return true;
    },
    release: async (args) => {
      assert.equal(args.p_lease, lease);
      calls.push("release");
      return true;
    },
  };
  return { record, objects, calls, stage };
}

test("a trusted lease binds both immutable objects to this original, without moderator authority", async () => {
  const { stage, calls } = await fixture();
  await prepareGalleryReview(id, stage);
  assert.deepEqual(calls, ["claim", "put", "put", "seal", "release"]);
});

test("unknown ownership never releases someone else's work", async () => {
  const { stage, calls } = await fixture();
  await assert.rejects(prepareGalleryReview(id, { ...stage, claim: async () => null }));
  assert.deepEqual(calls, []);
});

test("wrong path, digest, type, size, or generation never writes a derivative", async () => {
  for (const bad of [
    { path: "../file.png" }, { digest: "a".repeat(64) }, { mime: "image/jpeg" },
    { bytes: 52428801 }, { bytes: 12 }, { version: "" },
  ]) {
    const { stage, calls, record } = await fixture();
    Object.assign(record, bad);
    await assert.rejects(prepareGalleryReview(id, stage));
    assert.deepEqual(calls, ["claim", "release"]);
  }
});

test("mismatched read-back never selects the display copy", async () => {
  const { stage, calls, objects } = await fixture();
  await assert.rejects(prepareGalleryReview(id, { ...stage, put: async (path) => {
    objects.set(path, Uint8Array.of(0));
  } }), /mismatch/);
  assert.deepEqual(calls, ["claim", "release"]);
});

test("stale attestation and uncertain release fail closed, retaining both immutable objects", async () => {
  const { stage, objects } = await fixture();
  await assert.rejects(prepareGalleryReview(id, { ...stage, seal: async () => false }), /stale/);
  assert.equal(objects.size, 3);
  const next = await fixture();
  await assert.rejects(prepareGalleryReview(id, { ...next.stage, release: async () => false }), /ownership/);
  assert.equal(next.objects.size, 3);
});

test("the local operator cannot target hosted storage or run while disabled", async () => {
  const options = { enabled: false, project: "https://example.invalid", serviceKey: "fixture", sandbox: "mochirii-gallery-fixture-worker" };
  await assert.rejects(runIsolatedGalleryWorker(id, options), /disabled/);
  await assert.rejects(runIsolatedGalleryWorker(id, { ...options, enabled: true }), /disabled/);
});

test("a sandbox failure releases its lease without publishing or falling back", async () => {
  const { stage, calls } = await fixture();
  await assert.rejects(prepareGalleryReview(id, {
    ...stage,
    decode: async () => { throw new Error("Decoder unavailable."); },
  }), /Decoder unavailable/);
  assert.deepEqual(calls, ["claim", "release"]);
});

test("only exact bounded storage duplicate responses permit immutable readback", async () => {
  const signal = new AbortController().signal;
  const check = (value: unknown, status = 400) =>
    galleryWriteAcknowledged(Response.json(value, { status }), signal);
  assert(await check({ statusCode: "409", error: "Duplicate" }));
  assert(await check({ statusCode: 409, error: "Duplicate" }));
  assert(!await check({ statusCode: "403", error: "Duplicate" }));
  assert(!await check({ statusCode: "409", error: "Invalid" }));
  assert(!await check({ statusCode: "409", error: "Duplicate", detail: "x".repeat(1024) }));
  assert(!await check({ statusCode: "409", error: "Duplicate" }, 403));
  assert(!await galleryWriteAcknowledged(new Response("not json", { status: 400 }), signal));
});
