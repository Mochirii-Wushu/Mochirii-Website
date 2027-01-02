import { GALLERY_UUID, validateGalleryInputSize } from "./media-policy.ts";

const chunkSize = 6 * 1024 * 1024;
const path = "/storage/v1/upload/resumable";

export type GalleryTransfer = {
  id: string;
  owner: string;
  url?: string;
};

type Credentials = { owner: string; token: string };
type Options = {
  project: string;
  publicKey: string;
  session: () => Promise<Credentials | null>;
  signal: AbortSignal;
  progress: (percent: number) => void;
};

export function localGalleryProject(project: string) {
  return /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(project);
}

export function galleryUploadEndpoint(project: string) {
  if (localGalleryProject(project)) return new URL(path, project);
  const reference = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(project)?.[1];
  if (!reference) throw new Error("Unrecognized upload destination.");
  return new URL("https://" + reference + ".storage.supabase.co" + path);
}

// Remember the session only in the active form. After an uncertain PATCH, HEAD
// recovers the committed offset. Never follow redirects, overwrite, or DELETE.
export async function uploadGalleryOriginal(file: File, transfer: GalleryTransfer, options: Options) {
  validateGalleryInputSize(file.size);
  if (!GALLERY_UUID.test(transfer.owner) || !GALLERY_UUID.test(transfer.id)
    || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Invalid image.");
  const endpoint = galleryUploadEndpoint(options.project);
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(600_000)]);
  const sessionUrl = (location: string | null) => {
    if (!location || location.length > 4096) throw new Error("Upload session missing.");
    const url = new URL(location, endpoint);
    if (url.origin !== endpoint.origin || !url.pathname.startsWith(path + "/")
      || !url.pathname.slice(path.length + 1) || url.search || url.hash || url.username || url.password) {
      throw new Error("Unrecognized upload session.");
    }
    return url;
  };
  const send = async (method: "POST" | "HEAD" | "PATCH", headers: Record<string, string>, body?: Blob) => {
    signal.throwIfAborted();
    const target = method === "POST" ? endpoint : sessionUrl(transfer.url ?? null);
    const auth = await options.session();
    signal.throwIfAborted();
    if (!auth?.token || auth.owner !== transfer.owner) throw new Error("Sign in again.");
    return fetch(target, {
      method, body, signal, redirect: "error", credentials: "omit", cache: "no-store",
      headers: { ...headers, "Tus-Resumable": "1.0.0", "x-upsert": "false",
        authorization: "Bearer " + auth.token, apikey: options.publicKey },
    });
  };
  const readOffset = (response: Response) => {
    const value = response.headers.get("Upload-Offset");
    if (!value || !/^\d+$/.test(value) || Number(value) > file.size) throw new Error("Invalid upload offset.");
    return Number(value);
  };

  let offset = 0;
  if (transfer.url) {
    const status = await send("HEAD", {});
    if (status.status === 404 || status.status === 410) {
      // A fresh reservation read must establish whether the original survived.
      delete transfer.url;
      throw new Error("Upload session expired.");
    }
    if (!status.ok || status.headers.get("Upload-Length") !== String(file.size)) throw new Error("Upload unavailable.");
    offset = readOffset(status);
  } else {
    const metadata = {
      bucketName: "member-gallery",
      objectName: transfer.owner + "/tus-v1/" + transfer.id + "." + file.type.slice(6),
      contentType: file.type,
      cacheControl: "0",
    };
    const created = await send("POST", {
      "Upload-Length": String(file.size),
      "Upload-Metadata": Object.entries(metadata).map(([key, value]) => key + " " + btoa(value)).join(","),
    });
    if (created.status !== 201) throw new Error("Upload could not start.");
    transfer.url = sessionUrl(created.headers.get("Location")).href;
  }

  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const response = await send("PATCH", {
      "Content-Type": "application/offset+octet-stream", "Upload-Offset": String(offset),
    }, file.slice(offset, end));
    if (response.status !== 204 || readOffset(response) !== end) throw new Error("Upload interrupted.");
    offset = end;
    options.progress(Math.floor(offset * 100 / file.size));
  }
  signal.throwIfAborted();
}
