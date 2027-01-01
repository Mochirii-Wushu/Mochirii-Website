# Homepage live stream

## Source contract

The Website owns this feature. It has no Reaper, Discord, Droplet, member-auth,
database, storage, cron, EventSub or Instagram dependency. It uses the approved
`mochiriiguild` profile from `apps/web/config/public-urls.json`; the Edge handler
independently pins the same channel. A regression test must preserve this parity.
Ratz's rendered featured-stream pattern was studied, not copied. Its source-view
and backend status implementation were not verified.

Browser -> same-origin `GET /api/twitch/live` -> authenticated
`twitch-live-status` Edge Function -> Twitch Helix Get Streams.

The public contract is exactly
`{schemaVersion: 2, state, checkedAt, expiresAt, broadcastKey}`. State is `live`,
`offline` or `unknown`. Successful observations use canonical UTC ISO timestamps
exactly 60 seconds apart. A live observation requires a 64-character lowercase
hexadecimal broadcast key; offline requires a null key. Unknown requires all
three nullable fields to be null. Only a valid empty stream result means offline;
errors never become offline. Extra or missing fields, old versions and invalid
invariants fail closed. No v1 adapter or additional endpoint is provided.

The key is the lowercase SHA-256 digest of UTF-8
`mochirii:twitch-live:broadcast:v2`, a NUL byte, `mochiriiguild`, a NUL byte, and
the validated original decimal Twitch stream ID (1-32 digits, unchanged). It
uses built-in Web Crypto, never credentials or access tokens. The successful
observation time is captured before asynchronous hashing; hashing cannot renew
freshness and remains bounded by the existing request deadline/cancellation.
Public conformance vector: stream ID `123456789` gives
`1155d6ef8ad595090ba7f9bd04b891091ae0cdc34826206ddd7778ef02328e56`.
This deterministic public fingerprint is enumerable and correlatable, not
anonymization, authentication or tamper-proof evidence. The response contains
no raw stream ID, titles, viewer counts, credentials, diagnostics or URLs.

Vercel caches only successful public status for at most 30 seconds, capped to
the observation's remaining lifetime. The browser must revalidate; the private
upstream request and all Edge responses use no-store. There is no additional
Next/Edge status cache or stale-on-error policy. CDN caches are partitioned and
not a guaranteed global quota limiter. Visible pages poll every 30 seconds;
failures hide the section and back off 60 seconds. Independent expiry removes
live content even if a poll hangs. Hidden pages abort/pause and recheck on return.

The homepage card is below Hero with Guild Seal, before Guild Bulletin. It has
no offline placeholder. Only Watch here loads a muted official iframe; no SDK,
provider thumbnail, iframe, preconnection or other Twitch browser request is
allowed before activation. The available iframe box must be at least 400x300;
narrow layouts retain Watch on Twitch instead. The player is not covered by
custom controls. Activation is not persisted across page loads or unavailable
states. Shared profile links remain direct links with their existing boundaries.
Activation belongs only to the currently observed broadcast key. A newly
accepted different key clears activation before rendering, including live to
live transitions. The click handler rechecks the latest accepted observation,
the clicked key, visibility and current expiry before authorizing an iframe;
stale rendered controls cannot authorize a replacement broadcast. Activation
also resets on observed offline/unknown, expiry, backgrounding, unmount or
reload. No browser storage, telemetry or cross-tab consent is used.

A component-lifetime timestamp/observation fence survives unknown, expiry and
backgrounding. Older observations are rejected; equal-time duplicates are
allowed only with identical state, key and expiry. Equal-time contradictions
fail closed. Unavailable states do not erase or advance the ordering fence,
and cached repeats cannot extend the original expiry.

This detects a different stream ID only when a fresh observation reports it.
It does not detect broadcasts never observed or guarantee a new ID for every
encoder reconnect. The channel player can transition before the next poll;
polling is not a lossless broadcast boundary. The public fingerprint appears
in the status response/CDN cache; it is not retained as user tracking.
Only the Home document's frame policy permits `https://player.twitch.tv`.
Entering or leaving Home uses a document navigation so Next client navigation
cannot retain another page's policy; programmatic/history crossings also reload
before destination children mount. Other routes keep their original policies.

## Private configuration (names only)

Both runtime flags default disabled. This document does not authorize a provider
write, application creation, secret entry, deployment, merge or activation.

| Runtime | Name | Purpose |
| --- | --- | --- |
| Vercel server | `TWITCH_LIVE_ENABLED` | Exactly `true` only after release approval |
| Vercel server | `TWITCH_LIVE_PROXY_SECRET` | Dedicated 32-256 character high-entropy base64url/hex shared secret |
| Vercel server | `TWITCH_LIVE_PREVIEW_HOST` | Required in Preview. Single exact approved `*.vercel.app` hostname; no wildcard value |
| Vercel server | `TWITCH_LIVE_PREVIEW_PROJECT_REF` | Required in Preview and must match a distinct approved staging project |
| Supabase function secrets | `TWITCH_LIVE_ENABLED` | Exactly `true` only after release approval |
| Supabase function secrets | `TWITCH_LIVE_PROXY_SECRET` | Same dedicated secret; no unrelated credential reuse |
| Supabase function secrets | `TWITCH_LIVE_CLIENT_ID` | Dedicated Twitch status application's client ID |
| Supabase function secrets | `TWITCH_LIVE_CLIENT_SECRET` | Dedicated Twitch status application's client secret |

The existing Website Supabase URL selects the backend; Preview must bind to the
separately approved staging project, not production by accident. No member
bearer, service-role key or database secret is needed. Function JWT verification
is disabled only for this function because its handler authenticates the private
proxy header before any outbound call. Browser CORS is not enabled.

For each uncached lookup, issue an app token and validate it immediately.
Concurrent authenticated callers share the pending public observation. There is
no token cache or persistent session. The token is discarded after the lookup,
including on 401. Respect the upstream rate-limit reset and avoid immediate
retries. Measure app-token issuance and API quotas before approving activation.
An exact preview hostname must equal the deployment hostname. Its selected
backend must match the separate staging project pin and differ from production.
No member or broadcaster grant is requested.

## Validation and release order

1. Rebind branch/base/ownership and review the entire diff. Run
   `npm run toolchain:check`, `npm run check`, app toolchain/lint/build,
   `npm run test:twitch-live`, `npm run smoke:twitch-live`, official-profile
   smoke and Home/Gallery regressions. Include strict v2/mixed-version denial,
   digest failure/deadline, ordering, key-change consent and action-time click
   race fixtures. Use the existing browser installation.
2. Obtain exact approval for dedicated app credentials and separately scoped
   Preview/staging settings/deployment. The owner enters secrets privately;
   never request values in chat, print/hash them, or copy existing login secrets.
   No bulk deployment or shared baseline change may invalidate active Reaper
   evidence without coordination and the required exact approval.
3. Bind a new approved feature Preview hostname and staging backend. Confirm
   unauthenticated direct Edge requests do not reach Twitch, no browser Twitch
   requests occur before activation, and private credentials/proxy material are
   absent from public HTML/RSC/bundles. Only approved public channel/parent
   configuration may reach the client. Exercise real channel-live playback, offline removal,
   narrow mobile fallback and failure/expiry behavior with redacted evidence.
   Synthetic fixtures are not genuine hosted live/offline or restart proof.
   Keep both flags disabled while moving Edge, proxy and client to v2; mixed
   versions fail closed and are not grounds for a permissive fallback. Bind a
   new reviewed source manifest: prior v1 approval seals do not cover v2.
4. Obtain a separate exact production release/activation approval. Verify the
   reviewed commit, current security gates, protected publication and real
   production behavior. No such release has occurred merely by implementing.
5. Roll back by disabling the Website flag and verifying the card/player are
   gone after deployment. Disable the function flag separately if approved;
   remove only this feature's owned credentials/access under an exact cleanup
   decision. Never delete other integrations or evidentiary data.

Keep Supabase Free and the 50 MiB (52,428,800 byte) cap unchanged. Preserve
Gallery PR #619, media, audits and replay tombstones. Gallery stays held until
both full Reaper verification and explicit SAFE; this feature grants neither.

## Primary specifications

- [Twitch Get Streams](https://dev.twitch.tv/docs/api/reference/streams#get-streams)
- [Twitch video embed](https://dev.twitch.tv/docs/embed/video-and-clips/)
- [Twitch token validation](https://dev.twitch.tv/docs/authentication/validate-tokens/)
- [Twitch client credentials](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#client-credentials-grant-flow)
- [Supabase function authentication](https://supabase.com/docs/guides/functions/auth)
- [Vercel cache controls](https://vercel.com/docs/caching/cache-control-headers)
