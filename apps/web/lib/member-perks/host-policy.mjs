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
// Exact non-application metadata names from the current official Vercel/AWS
// runtime contracts. No prefix exemption. Required Vercel deployment fields
// are still validated above the environment scan, never trusted by presence.
// https://vercel.com/docs/environment-variables/reserved-environment-variables
// https://vercel.com/docs/environment-variables/system-environment-variables
// https://vercel.com/docs/environment-variables/framework-environment-variables
// https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html
const runtimeMetadata = new Set([
  "AWS_EXECUTION_ENV", "AWS_LAMBDA_LOG_GROUP_NAME", "AWS_LAMBDA_LOG_STREAM_NAME",
  "AWS_LAMBDA_FUNCTION_NAME", "AWS_LAMBDA_FUNCTION_MEMORY_SIZE", "AWS_LAMBDA_FUNCTION_VERSION",
  "AWS_LAMBDA_INITIALIZATION_TYPE", "AWS_LAMBDA_RUNTIME_API", "AWS_LAMBDA_MAX_CONCURRENCY",
  "AWS_LAMBDA_METADATA_API", "AWS_REGION", "AWS_DEFAULT_REGION",
  "AWS_XRAY_CONTEXT_MISSING", "AWS_XRAY_DAEMON_ADDRESS", "AWS_LAMBDA_DOTNET_PREJIT",
  "NOW_REGION", "TZ", "LAMBDA_TASK_ROOT", "LAMBDA_RUNTIME_DIR", "_HANDLER", "_X_AMZN_TRACE_ID",
  "PATH", "HOME", "TEMP", "LANG", "LD_LIBRARY_PATH", "NODE_PATH", "NODE_OPTIONS", "PYTHONPATH", "GEM_PATH",
  "VERCEL", "CI", "VERCEL_ENV", "VERCEL_TARGET_ENV", "VERCEL_URL", "VERCEL_BRANCH_URL",
  "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_REGION", "VERCEL_DEPLOYMENT_ID",
  "VERCEL_PROJECT_ID", "VERCEL_PROJECT_NAME", "VERCEL_SKEW_PROTECTION_ENABLED",
  "VERCEL_HASH_SALT", "VERCEL_GIT_PROVIDER", "VERCEL_GIT_REPO_SLUG", "VERCEL_GIT_REPO_OWNER",
  "VERCEL_GIT_REPO_ID", "VERCEL_GIT_COMMIT_REF", "VERCEL_GIT_COMMIT_SHA",
  "VERCEL_GIT_COMMIT_MESSAGE", "VERCEL_GIT_COMMIT_AUTHOR_LOGIN", "VERCEL_GIT_COMMIT_AUTHOR_NAME",
  "VERCEL_GIT_PREVIOUS_SHA", "VERCEL_GIT_PULL_REQUEST_ID",
  "NEXT_PUBLIC_VERCEL_ENV", "NEXT_PUBLIC_VERCEL_TARGET_ENV", "NEXT_PUBLIC_VERCEL_URL",
  "NEXT_PUBLIC_VERCEL_BRANCH_URL", "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "NEXT_PUBLIC_VERCEL_HASH_SALT",
  "NEXT_PUBLIC_VERCEL_GIT_PROVIDER", "NEXT_PUBLIC_VERCEL_GIT_REPO_SLUG", "NEXT_PUBLIC_VERCEL_GIT_REPO_OWNER",
  "NEXT_PUBLIC_VERCEL_GIT_REPO_ID", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA",
  "NEXT_PUBLIC_VERCEL_GIT_COMMIT_MESSAGE", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_AUTHOR_LOGIN",
  "NEXT_PUBLIC_VERCEL_GIT_COMMIT_AUTHOR_NAME", "NEXT_PUBLIC_VERCEL_GIT_PULL_REQUEST_ID",
  "VERCEL_ANALYTICS_ID",
]);
// The reserved AWS names cannot be configured as Vercel project variables.
// All of these platform handles are opaque to this app: never read or forward.
const opaquePlatformNames = new Set([
  "VERCEL_AUTOMATION_BYPASS_SECRET", "VERCEL_OIDC_TOKEN", "AWS_ACCESS_KEY", "AWS_SECRET_KEY",
  // Vercel remote cache handles. Verify neither is customer-configured in the
  // same metadata preflight. User-provided TURBO_TOKEN remains forbidden.
  // https://github.com/vercel/turborepo/blob/main/crates/turborepo-config/src/override_env.rs
  "VERCEL_ARTIFACTS_TOKEN", "VERCEL_ARTIFACTS_OWNER",
]);
// Vercel can inject nonusable placeholders for these three configurable names.
// Runtime values alone cannot prove their provenance. The independent, fresh
// metadata-only preflight must verify no customer AWS credentials among ALL
// effective branch, Preview, shared and integration bindings before each
// approved manual review. The attestation flag is never a credential or grant.
const awsCredentialAttestation = "MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS";
const configurableAwsCredentialNames = new Set([
  "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN",
]);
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
const credentialVariable = /(?:^|_)(?:SECRET|TOKEN|PASSWORD|API_KEY|SERVICE_ROLE|PRIVATE_KEY|WEBHOOK|CREDENTIALS?)(?:_|$)/i;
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
        reviewFlags.some((key) => !inactive(env[key])) || !inactive(env[awsCredentialAttestation]) ||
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
    // These exact runtime names are not app configuration. Skip before any
    // value access; none of their values are needed by the review.
    if (runtimeMetadata.has(key) || opaquePlatformNames.has(key)) continue;
    if (configurableAwsCredentialNames.has(key)) {
      if (env[awsCredentialAttestation] === "1") continue;
      throw new Error("Hosted review refuses configurable AWS credential variable without independent metadata attestation: " + key);
    }
    // Reject credential names and opaque-handle aliases before any value
    // access. Only the exact attestation flag is a non-secret configuration.
    if (/^(?:NEXT_PUBLIC_)?AWS(?:_|$)/i.test(key) ||
        /^(?:NEXT_PUBLIC_)?VERCEL_ARTIFACTS_OWNER(?:_|$)/i.test(key) ||
        (key !== awsCredentialAttestation && credentialVariable.test(key))) {
      throw new Error("Hosted review refuses unrecognized runtime or credential variable: " + key);
    }
    const value = env[key];
    if (value === undefined || value === "") continue;
    if (reviewFlags.includes(key) || key === "NEXT_PUBLIC_SUPABASE_URL" ||
        key === "NEXT_PUBLIC_SITE_URL" || key === "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" || key === "MOCHIRII_SOCIAL_OAUTH_CLIENT_ID") continue;
    if (key === awsCredentialAttestation && (value === "1" || inactive(value))) continue;
    if (disabledFlags.has(key) && inactive(value)) continue;
    if (disabledFlags.has(key) || providerVariable.test(key) ||
        telemetryVariable.test(key) || key.startsWith("JADE_TEST_") ||
        key === "NEXT_PUBLIC_AUTH_PROVIDER_IDS" || key === "NEXT_PUBLIC_AUTH_PROVIDER_PLACEHOLDER_IDS") {
      // Never include the configured value or credentials in build/runtime logs.
      throw new Error("Hosted review refuses configured provider, credential, live feature, or fixture variable: " + key);
    }
  }
  return "review";
}

assertHostPolicy(process.env);
