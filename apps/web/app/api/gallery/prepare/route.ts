import { decodeGalleryRequest } from "@/lib/gallery/cloud-decoder";
import { SUPABASE_PROJECT_REF } from "@/lib/public-urls";

export const runtime = "nodejs";
export const maxDuration = 45;

export function POST(request: Request) {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const production = process.env.VERCEL_ENV === "production" && process.env.VERCEL_GIT_COMMIT_REF === "main"
    && configured === "https://" + SUPABASE_PROJECT_REF + ".supabase.co";
  const local = !process.env.VERCEL && !process.env.VERCEL_ENV && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(configured);
  return decodeGalleryRequest(request, production || local ? configured : "");
}
