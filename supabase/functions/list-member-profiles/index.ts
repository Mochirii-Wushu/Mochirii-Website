import "@supabase/functions-js/edge-runtime.d.ts";
import { handleLegacyProfileReader } from "../_shared/legacy-profile-reader.ts";
import { withProtectedCors } from "../_shared/cors.ts";

Deno.serve((req: Request) => withProtectedCors(req, handleRequest(req)));

async function handleRequest(req: Request): Promise<Response> {
  return handleLegacyProfileReader(req, "directory");
}
