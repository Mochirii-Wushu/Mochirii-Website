// This creates source copies for local testing only. It never starts services,
// changes the live feature gates or links a project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const target = process.env.SUPABASE_LOCAL_WORKDIR;
assert.ok(target && path.isAbsolute(target), "Set SUPABASE_LOCAL_WORKDIR to a new absolute path");
const workdir = path.resolve(target);
const revision = execFileSync("git", ["rev-parse", "--short=8", "HEAD"], { encoding: "utf8" }).trim();
assert.match(revision, /^[0-9a-f]{8}$/u);
const project = "mochirii-cakes-staging-" + revision;
const network = "mochirii-cakes-only-" + revision;
const webRoot = path.join(workdir, "browser");
assert.ok(!existsSync(workdir), "Staging workdir already exists");
assert.equal(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }), "", "Use a clean commit");
execFileSync(process.execPath, ["scripts/prepare-supabase-local-preview-workdir.mjs",
  "--destination", workdir, "--project-id", project, "--port-base", "57400"]);
const supabase = path.join(workdir, "supabase");
const configPath = path.join(supabase, "config.toml");
const config = readFileSync(configPath, "utf8");
assert.ok(!/^\[(api|auth|db.pooler|studio|local_smtp|analytics|edge_runtime|functions.mochi-cakes-stage)\]/mu.test(config));
writeFileSync(configPath, config.trimEnd() + `

[api]
port = 57401
[auth]
site_url = "http://127.0.0.1:8795"
[db.pooler]
enabled = false
port = 57409
[studio]
enabled = false
port = 57403
[local_smtp]
enabled = false
port = 57404
[analytics]
enabled = false
port = 57407
[edge_runtime]
inspector_port = 57408
policy = "per_worker"

[functions.mochi-cakes-stage]
enabled = true
verify_jwt = true
import_map = "./functions/mochi-cakes-stage/deno.json"
entrypoint = "./functions/mochi-cakes-stage/index.ts"
`);

const edge = path.join(supabase, "functions/mochi-cakes-stage");
mkdirSync(edge);
copyFileSync(path.join(supabase, "functions/mochi-cakes/deno.json"), path.join(edge, "deno.json"));
writeFileSync(path.join(edge, "index.ts"), `import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { getServiceRoleKey } from "../_shared/supabase-service-role.ts";
import { withProtectedCors } from "../_shared/cors.ts";
import { handleCakes } from "../mochi-cakes/handler.ts";

Deno.serve((req) => {
  const url = Deno.env.get("SUPABASE_URL");
  if (url !== "http://kong:8000") return new Response(null, { status: 403 });
  const key = getServiceRoleKey();
  const admin = key ? createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) : null;
  return withProtectedCors(req, handleCakes(req, admin, true, true));
});
`);

mkdirSync(webRoot);
const archive = path.join(webRoot, "source.tar");
execFileSync("git", ["archive", "--format=tar", "-o", archive, "HEAD", "apps/web", "supabase/functions/_shared"]);
execFileSync("tar", ["-xf", archive, "-C", webRoot]);
const web = path.join(webRoot, "apps/web");
// The test-only page calls the actual member component without activating the release flags.
writeFileSync(path.join(web, "app/[...not-found]/page.tsx"), `import { notFound } from "next/navigation";
import { findJadePavilionRoute } from "@/lib/member-perks/jade-routes";
import { MemberJadePavilion } from "@/components/jade-pavilion/MemberJadePavilion";
import "@/app/styles/jade-pavilion.css";

export const metadata = { robots: { index: false, follow: false } };

export default async function BrowserFixture({ params }: { params: Promise<{ "not-found": string[] }> }) {
  const route = findJadePavilionRoute((await params)["not-found"]);
  if (!route) notFound();
  if (route.view.page === "profile") return <MemberJadePavilion shared profiles />;
  // Exercise the existing wallet controls and the separately gated profile on Account.
  return <MemberJadePavilion view={route.view} contributions />;
}
`);
// Exercise the private account projection only in the isolated web copy.
const accountPath = path.join(web, "app/account/page.tsx");
const accountPage = readFileSync(accountPath, "utf8");
const gate = "isMemberCollectionConfigured() && await isMemberPerksPreviewEnabled()";
assert.ok(accountPage.includes(gate));
writeFileSync(accountPath, accountPage.replace(gate, "true")
  .replace('import { isMemberCollectionConfigured, isMemberPerksPreviewEnabled, isMemberProfileConfigured } from "@/lib/member-perks/preview";', "")
  .replace("profiles={isMemberProfileConfigured()}", "profiles"));
const nextPath = path.join(web, "next.config.ts");
const nextConfig = readFileSync(nextPath, "utf8");
const connect = "connect-src 'self' https://*.supabase.co";
assert.ok(nextConfig.includes(connect));
writeFileSync(nextPath, nextConfig.replace(connect, "connect-src 'self' http://127.0.0.1:57401 https://*.supabase.co"));
console.log("Prepared isolated project " + project + " on network " + network);
console.log("Run the pinned CLI with --workdir and --network-id. Use only the local database and local browser fixture.");
