import type { GallerySubmissionMetadata } from "./types";

export const galleryPlatforms = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" } as const;
export type GalleryPlatform = keyof typeof galleryPlatforms;

export function galleryChoices(metadata: GallerySubmissionMetadata) {
  if (metadata.galleryPermission !== true) throw new Error("Please confirm permission for the Gallery.");
  const alias = metadata.creditAlias?.trim().normalize("NFC") || "";
  if (alias && (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,31}$/u.test(alias) || alias.includes(".."))) {
    throw new Error("Use a credit of up to 32 characters. Start with a letter or number and use only letters, numbers, spaces, dots, hyphens or underscores.");
  }
  return {
    gallery_credit_alias: alias || null,
    instagram_opt_in: metadata.instagramOptIn === true,
    facebook_opt_in: metadata.facebookOptIn === true,
    tiktok_opt_in: metadata.tiktokOptIn === true,
  };
}

// Validate the private source before upload. The moderator must independently
// verify the stored bytes, decode them and approve a separate display copy.
export function galleryFileType(bytes: Uint8Array) {
  const matches = (offset: number, ...signature: number[]) =>
    signature.every((byte, index) => bytes[index + offset] === byte);
  if (matches(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (matches(0, 137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
  if (matches(0, 82, 73, 70, 70) && matches(8, 87, 69, 66, 80) && matches(12, 86, 80, 56)) {
    if (bytes[15] === 88 && (bytes[20] & 2)) return null;
    if ([32, 76, 88].includes(bytes[15])) return "image/webp";
  }
  return null;
}

export async function inspectGalleryFile(file: File, original?: ArrayBuffer) {
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (galleryFileType(header) !== file.type) throw new Error("Choose a still image that matches its file type.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
  } catch {
    throw new Error("This image could not be read. Export a new JPEG, PNG or WebP and try again.");
  } finally {
    URL.revokeObjectURL(url);
  }
  const digest = await crypto.subtle.digest("SHA-256", original ?? await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
