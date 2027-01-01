import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { galleryUploadEndpoint, uploadGalleryOriginal, type GalleryTransfer } from "./resumable-upload.ts";

const project = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
const url = galleryUploadEndpoint(project).href + "/synthetic";
const file = new File(["sample"], "do-not-include.png", { type: "image/png" });
const owner = randomUUID();
const transfer = (): GalleryTransfer => ({ id: randomUUID(), owner });
const options = () => ({
  project, publicKey: "sample", signal: new AbortController().signal, progress: () => {},
  session: async () => ({ owner, token: "sample" }),
});

test("target is exact and limited to the configured service", () => {
  const ref = "a".repeat(20);
  assert.equal(galleryUploadEndpoint("https://" + ref + ".supabase.co").hostname, ref + ".storage.supabase.co");
  for (const bad of ["http://example.test", project + "/path", project + "?x", project + "#x", "https://example.test",
    "https://actor@" + ref + ".supabase.co", "https://" + ref + ".supabase.co.invalid"]) {
    assert.throws(() => galleryUploadEndpoint(bad));
  }
});

test("no bearer is attached to a foreign Location or an out-of-scope resume", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", async () =>
    new Response(null, { status: 201, headers: { Location: "https://untrusted.invalid/file" } }));
  await assert.rejects(uploadGalleryOriginal(file, transfer(), options()), /Unrecognized/);
  for (const invalid of ["https://untrusted.invalid/file", url + "?x", project + "/storage/v1/object/file"]) {
    await assert.rejects(uploadGalleryOriginal(file, { ...transfer(), url: invalid }, options()), /Unrecognized/);
  }
  assert.equal(calls.mock.callCount(), 1);
});

test("an expired resume is forgotten without a second POST or deleting a file", async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (_target: URL, init: RequestInit) => {
    seen.push(init.method!);
    return new Response(null, { status: 410 });
  });
  const item = { ...transfer(), url };
  await assert.rejects(uploadGalleryOriginal(file, item, options()), /expired/);
  assert.equal(item.url, undefined);
  assert.deepEqual(seen, ["HEAD"]);
});

test("a new identity, missing session or cancel during refresh stops before sending", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", () => { throw new Error("network"); });
  const controller = new AbortController();
  for (const session of [
    async () => ({ owner: randomUUID(), token: "other" }),
    async () => null,
    async () => { controller.abort(); return { owner, token: "sample" }; },
  ]) {
    await assert.rejects(uploadGalleryOriginal(file, transfer(), { ...options(), session, signal: controller.signal }));
  }
  assert.equal(calls.mock.callCount(), 0);
});

test("a lost completion is reconciled by HEAD with no duplicate upload or local filename", async (t) => {
  const item = transfer();
  const methods: string[] = [];
  const config = options();
  t.mock.method(globalThis, "fetch", async (_target: URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    methods.push(init.method!);
    assert.equal(headers.get("x-upsert"), "false");
    assert.equal(init.redirect, "error");
    if (init.method === "POST") {
      assert(!headers.get("Upload-Metadata")!.includes(btoa(file.name)));
      return new Response(null, { status: 201, headers: { Location: url } });
    }
    if (init.method === "PATCH") throw new Error("lost ACK");
    return new Response(null, { status: 200, headers: { "Upload-Length": "6", "Upload-Offset": "6" } });
  });
  await assert.rejects(uploadGalleryOriginal(file, item, config), /lost ACK/);
  await uploadGalleryOriginal(file, item, config);
  assert.deepEqual(methods, ["POST", "PATCH", "HEAD"]);
});

test("an inconsistent offset never silently moves past a missing part", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    new Response(null, { status: 200, headers: { "Upload-Length": "6", "Upload-Offset": "7" } }));
  await assert.rejects(uploadGalleryOriginal(file, { ...transfer(), url }, options()), /offset/);
});
