import "@supabase/functions-js/edge-runtime.d.ts";
import { handleLegacyProfileReader } from "../_shared/legacy-profile-reader.ts";

Deno.serve((req: Request) => handleLegacyProfileReader(req, "cards"));
