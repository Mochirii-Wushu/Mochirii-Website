// Imported by the server layout and run before npm builds. Route guards alone
// cannot protect the artwork and fonts in a deployed static media directory.
// Vercel controls authentication outside the application; review approval must
// include verifying Standard Protection and an unauthenticated request.
const reviewBranch = "mochi/guild-release-20270101";
const reviewHost = /^mochirii-[a-z0-9-]+-mochirii\.vercel\.app$/;
// RFC 2606 .invalid: no DNS-backed production service can be selected by this URL.
const reviewSupabase = "https://mochirii-review.invalid";
const reviewKeySentinel = "mochirii-review-disabled";
const reviewFlags = [
  "MOCHIRII_HOSTED_REVIEW_APPROVED",
  "MOCHIRII_CAKES_REVIEW_ART_APPROVED",
  "NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW",
];
const disabledFlags = new Set([
  "MOCHIRII_CAKES_ART_APPROVED",
  "MOCHIRII_CAKES_EXPANSION_APPROVED",
  "MOCHIRII_PRODUCTION_RELEASE_APPROVED",
  "MOCHIRII_CAKES_ENABLED",
  "MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED",
  "MOCHIRII_CAKES_EARNING_APPROVED",
  "MOCHIRII_PROFILES_ENABLED",
  "MOCHIRII_FORUMS_DISCOURSE_CONNECT_ENABLED",
  "MOCHIRII_JIANGHU_REVIEW",
  "MOCHIRII_LOCAL_REVIEW_FIXTURES",
  "NEXT_PUBLIC_GALLERY_STAGE",
  "NEXT_PUBLIC_PHONE_AUTH_READY",
  "NEXT_PUBLIC_AUTH_CAPTCHA_ENABLED",
  "RAFFLE_PUBLIC_RENDER_FIXTURES",
  "TWITCH_LIVE_ENABLED",
]);
const providerVariable =
  /^(?:NEXT_PUBLIC_)?(?:SUPABASE|POSTGRES|DATABASE|DISCORD|TWITCH|META|FACEBOOK|INSTAGRAM|TIKTOK|PIXELFED|DISCOURSE|SOCIAL|REAPER|MOCHI_PETS|MOCHIRII|AWS|SPACES|DIGITALOCEAN|CLOUDFLARE|GOOGLE|APPLE|OAUTH|SPOTIFY)(?:_|$)/;
const credentialVariable = /(?:^|_)(?:SECRET|TOKEN|PASSWORD|API_KEY|SERVICE_ROLE|PRIVATE_KEY|WEBHOOK|CREDENTIALS?)(?:_|$)/;
const telemetryVariable = /^(?:NEXT_PUBLIC_)?VERCEL_(?:ANALYTICS|SPEED_INSIGHTS)(?:_|$)/;
const inactive = (value) => value === undefined || value === "" || value === "0" || value === "false";

export function assertHostPolicy(env) {
  // Preserve local development and isolated SQLite fixtures exactly as before.
  if (!env.VERCEL && !env.VERCEL_ENV) return "local";

  if (env.VERCEL !== "1") {
    throw new Error("Hosted builds require verified Vercel system environment variables.");
  }

  if (env.VERCEL_ENV === "production") {
    if (env.VERCEL_TARGET_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF !== "main" ||
        env.MOCHIRII_CAKES_ART_APPROVED !== "1" ||
        env.MOCHIRII_CAKES_EXPANSION_APPROVED !== "1" ||
        env.MOCHIRII_PRODUCTION_RELEASE_APPROVED !== "1" ||
        reviewFlags.some((key) => !inactive(env[key])) ||
        env.NEXT_PUBLIC_SUPABASE_URL === reviewSupabase || env.NEXT_PUBLIC_SITE_URL === reviewSupabase ||
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === reviewKeySentinel || env.MOCHIRII_SOCIAL_OAUTH_CLIENT_ID === reviewKeySentinel) {
      throw new Error("Production builds require main and explicit production release and public artwork approval, without review configuration.");
    }
    if (!inactive(env.MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED) &&
        (env.MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED !== "1" ||
         env.MOCHIRII_CAKES_ENABLED !== "1" || env.MOCHIRII_CAKES_EARNING_APPROVED !== "1")) {
      throw new Error("Production credit earning requires separate explicit earning approval.");
    }
    return "production";
  }

  if (env.VERCEL_ENV !== "preview" || env.VERCEL_TARGET_ENV !== "preview" ||
      env.VERCEL_GIT_COMMIT_REF !== reviewBranch ||
      !reviewHost.test(env.VERCEL_URL ?? "") ||
      reviewFlags.some((key) => env[key] !== "1")) {
    throw new Error("Hosted builds are limited to the explicitly approved artwork review on the canonical preview branch.");
  }

  // The two public feeds otherwise fall back to the production project if no
  // URL is set. The review uses an inert URL and must never have a usable key.
  if (env.NEXT_PUBLIC_SUPABASE_URL !== reviewSupabase ||
      (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== reviewKeySentinel) ||
      (env.MOCHIRII_SOCIAL_OAUTH_CLIENT_ID && env.MOCHIRII_SOCIAL_OAUTH_CLIENT_ID !== reviewKeySentinel) ||
      (env.NEXT_PUBLIC_SITE_URL && env.NEXT_PUBLIC_SITE_URL !== reviewSupabase &&
       env.NEXT_PUBLIC_SITE_URL !== "https://" + env.VERCEL_URL)) {
    throw new Error("Hosted review requires an inert Supabase/site configuration and absent or inert NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and MOCHIRII_SOCIAL_OAUTH_CLIENT_ID values.");
  }

  for (const key of Object.keys(env)) {
    // Vercel injects this reserved system variable when automation protection
    // has an existing key. Its presence is not application configuration.
    // Skip the exact name before reading any value; never use or forward it.
    if (key === "VERCEL_AUTOMATION_BYPASS_SECRET") continue;
    const value = env[key];
    if (value === undefined || value === "") continue;
    if (reviewFlags.includes(key) || key === "NEXT_PUBLIC_SUPABASE_URL" ||
        key === "NEXT_PUBLIC_SITE_URL" || key === "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" || key === "MOCHIRII_SOCIAL_OAUTH_CLIENT_ID" ||
        // These two system-populated Vercel identifiers are not application
        // provider secrets or telemetry emitters. The review shell mounts neither telemetry component.
        key === "VERCEL_OIDC_TOKEN" || key === "VERCEL_ANALYTICS_ID") continue;
    if (disabledFlags.has(key) && inactive(value)) continue;
    if (disabledFlags.has(key) || providerVariable.test(key) || credentialVariable.test(key) ||
        telemetryVariable.test(key) || key.startsWith("JADE_TEST_") ||
        key === "NEXT_PUBLIC_AUTH_PROVIDER_IDS" || key === "NEXT_PUBLIC_AUTH_PROVIDER_PLACEHOLDER_IDS") {
      // Never include the configured value or credentials in build/runtime logs.
      throw new Error("Hosted review refuses configured provider, credential, live feature, or fixture variable: " + key);
    }
  }
  return "review";
}

assertHostPolicy(process.env);
