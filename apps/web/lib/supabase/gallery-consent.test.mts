import assert from "node:assert/strict";
import test from "node:test";
import { galleryChoices, galleryFileType, inspectGalleryFile } from "./gallery-consent.ts";

test("website consent is required and every platform is independent", () => {
  assert.throws(() => galleryChoices({ instagramOptIn: true }));
  for (let mask = 0; mask < 8; ++mask) {
    const choices = galleryChoices({
      galleryPermission: true,
      instagramOptIn: Boolean(mask & 1),
      facebookOptIn: Boolean(mask & 2),
      tiktokOptIn: Boolean(mask & 4),
    });
    assert.equal(choices.instagram_opt_in, Boolean(mask & 1));
    assert.equal(choices.facebook_opt_in, Boolean(mask & 2));
    assert.equal(choices.tiktok_opt_in, Boolean(mask & 4));
    assert.equal(choices.gallery_credit_alias, null);
  }
  const legacy = galleryChoices({ galleryPermission: true, instagramOptIn: true });
  assert(!legacy.facebook_opt_in && !legacy.tiktok_opt_in);
});

test("credit is optional, normalized, bounded and rejects contact or markup", () => {
  const alias = (creditAlias: string) => galleryChoices({ galleryPermission: true, creditAlias }).gallery_credit_alias;
  assert.equal(alias("   "), null);
  assert.equal(alias("  Cafe\u0301 月  "), "Café 月");
  for (const invalid of ["<b>", "@someone", "test@example.org", "a".repeat(33), "A\u202Eabc", "https://example.org"]) {
    assert.throws(() => alias(invalid));
  }
});

test("signatures reject wrong MIME, truncation and animated WebP before decoding", async () => {
  assert.equal(galleryFileType(Uint8Array.of(255, 216, 255)), "image/jpeg");
  assert.equal(galleryFileType(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)), "image/png");
  const webp = new TextEncoder().encode("RIFFxxxxWEBPVP8Xxxxx\x02");
  assert.equal(galleryFileType(webp), null);
  webp[20] = 0;
  assert.equal(galleryFileType(webp), "image/webp");
  assert.equal(galleryFileType(webp.slice(0, 5)), null);
  await assert.rejects(inspectGalleryFile(new File([webp], "private.png", { type: "image/png" })), /matches its file type/);
});

test("a decode error prevents hashing and the exact original bytes determine the digest", async (t) => {
  const source = new File([Uint8Array.of(255, 216, 255, 0)], "original.jpg", { type: "image/jpeg" });
  class Decoder {
    naturalWidth = 1;
    naturalHeight = 1;
    async decode() {}
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, "Image");
  Object.defineProperty(globalThis, "Image", { configurable: true, value: Decoder });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "Image", previous);
    else Reflect.deleteProperty(globalThis, "Image");
  });
  const revoke = t.mock.method(URL, "revokeObjectURL");
  assert.equal(await inspectGalleryFile(source), "374ffede23adbc8bc625205f4bf86750807ffb6ce71fc7d10cac8bded0872bf5");
  t.mock.method(Decoder.prototype, "decode", async () => { throw new Error("invalid image"); });
  await assert.rejects(inspectGalleryFile(source), /could not be read/);
  assert.equal(revoke.mock.callCount(), 2);
});
