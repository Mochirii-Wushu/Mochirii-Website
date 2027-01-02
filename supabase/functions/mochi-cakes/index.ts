import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { getServiceRoleKey } from "../_shared/supabase-service-role.ts";
import { withProtectedCors } from "../_shared/cors.ts";
import { handleCakes } from "./handler.ts";

async function handleRequest(req: Request): Promise<Response> {
  if (
    Deno.env.get("MOCHIRII_CAKES_ENABLED") !== "1" ||
    Deno.env.get("MOCHIRII_CAKES_EXPANSION_APPROVED") !== "1" ||
    Deno.env.get("MOCHIRII_CAKES_ART_APPROVED") !== "1"
  ) return handleCakes(req, null);
  const url = Deno.env.get("SUPABASE_URL");
  const key = getServiceRoleKey();
  const admin = url && key
    ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    : null;
  return handleCakes(req, admin, Deno.env.get("MOCHIRII_PROFILES_ENABLED") === "1",
    Deno.env.get("MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED") === "1");
}

Deno.serve((req) => withProtectedCors(req, handleRequest(req)));
