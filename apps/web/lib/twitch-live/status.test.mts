import assert from "node:assert/strict";
import test from "node:test";
import {
  canActivateLiveStatus,
  isApprovedTwitchChannel,
  isOrderedLiveStatus,
  meetsTwitchPlayerMinimum,
  parseLiveStatus,
  twitchPlayerUrl,
  unknownLiveStatus,
  type LiveStatus,
} from "./status.ts";

const CHECKED_AT = "2026-10-19T00:00:00.000Z";
const EXPIRES_AT = "2026-10-19T00:01:00.000Z";
const NOW = Date.parse(CHECKED_AT) + 30_000;
const CHANNEL = "https://www.twitch.tv/mochiriiguild";
const KEY_A = "1155d6ef8ad595090ba7f9bd04b891091ae0cdc34826206ddd7778ef02328e56";
const KEY_B = "6aa07e1aee0feac19feb6f1c609a0ce2baf29b15e504384dcf0542cdcda29239";
const LIVE: LiveStatus = { schemaVersion: 2, state: "live", checkedAt: CHECKED_AT, expiresAt: EXPIRES_AT, broadcastKey: KEY_A };

test("the exact live and offline DTOs retain their original observation deadlines", () => {
  for (const state of ["live", "offline"] as const) {
    const payload = { ...LIVE, state, broadcastKey: state === "live" ? KEY_A : null };
    assert.deepEqual(parseLiveStatus(payload, NOW), payload);
    assert.deepEqual(parseLiveStatus(payload, Date.parse(EXPIRES_AT) - 1), payload);
    assert.equal(parseLiveStatus(payload, Date.parse(EXPIRES_AT)), null);
    assert.equal(parseLiveStatus(payload, Date.parse(EXPIRES_AT) + 1), null);
  }
});

test("unknown is the minimal timestamp-free fail-closed contract", () => {
  assert.deepEqual(parseLiveStatus(unknownLiveStatus(), NOW), { schemaVersion: 2, state: "unknown", checkedAt: null, expiresAt: null, broadcastKey: null });
  assert.notEqual(unknownLiveStatus(), unknownLiveStatus());
  assert.equal(parseLiveStatus({ ...LIVE, state: "unknown" }, NOW), null);
  assert.equal(parseLiveStatus({ ...unknownLiveStatus(), broadcastKey: KEY_A }, NOW), null);
});

test("malformed, extended, or noncanonical status records are rejected", () => {
  const valid = LIVE;
  for (const payload of [
    null, [], "live", 1, {},
    { ...valid, channel: "other" },
    { ...valid, token: "sentinel" },
    { ...valid, state: "LIVE" },
    { ...valid, schemaVersion: 1 },
    { ...valid, schemaVersion: "2" },
    { ...valid, schemaVersion: 3 },
    { state: "live", checkedAt: CHECKED_AT, expiresAt: EXPIRES_AT },
    { state: "live", checkedAt: CHECKED_AT },
    { ...valid, checkedAt: null },
    { ...valid, expiresAt: 0 },
    { ...valid, checkedAt: "2026-10-19T00:00:00Z" },
    { ...valid, checkedAt: "2026-10-19T08:00:00.000+08:00" },
    { ...valid, checkedAt: "2026-02-30T00:00:00.000Z" },
    { ...valid, expiresAt: "2026-10-19T00:00:59.999Z" },
    { ...valid, expiresAt: "2026-10-19T00:01:00.001Z" },
    { ...valid, broadcastKey: null },
    { ...valid, broadcastKey: KEY_A.toUpperCase() },
    { ...valid, broadcastKey: KEY_A.slice(1) },
    { ...valid, broadcastKey: KEY_A + "0" },
    { ...valid, broadcastKey: "g".repeat(64) },
    { ...valid, broadcastKey: 123 },
    { ...valid, state: "offline" },
    { ...unknownLiveStatus(), checkedAt: CHECKED_AT },
  ]) assert.equal(parseLiveStatus(payload, NOW), null);
  assert.equal(parseLiveStatus(valid, Number.NaN), null);
});

test("future observations allow only the explicit five-second clock skew", () => {
  const valid = LIVE;
  assert.deepEqual(parseLiveStatus(valid, Date.parse(CHECKED_AT) - 5_000), valid);
  assert.equal(parseLiveStatus(valid, Date.parse(CHECKED_AT) - 5_001), null);
});

test("every v2 field is required, and unknown/offline may never carry a broadcast identity", () => {
  for (const field of Object.keys(LIVE)) {
    const missing = { ...LIVE } as Record<string, unknown>;
    delete missing[field];
    assert.equal(parseLiveStatus(missing, NOW), null, field);
  }
  for (const state of ["offline", "unknown"]) {
    for (const broadcastKey of [KEY_A, "", 0, undefined]) {
      const payload = state === "offline" ? { ...LIVE, state, broadcastKey } : { ...unknownLiveStatus(), broadcastKey };
      assert.equal(parseLiveStatus(payload, NOW), null);
    }
  }
});

test("the observation fence permits only newer observations or exact equal-time duplicates", () => {
  const later = { ...LIVE, checkedAt: "2026-10-19T00:00:10.000Z", expiresAt: "2026-10-19T00:01:10.000Z", broadcastKey: KEY_B };
  assert.equal(isOrderedLiveStatus(LIVE, null), true);
  assert.equal(isOrderedLiveStatus({ ...LIVE }, LIVE), true);
  assert.equal(isOrderedLiveStatus(later, LIVE), true);
  assert.equal(isOrderedLiveStatus(LIVE, later), false);
  assert.equal(isOrderedLiveStatus({ ...LIVE, broadcastKey: KEY_B }, LIVE), false);
  assert.equal(isOrderedLiveStatus({ ...LIVE, state: "offline", broadcastKey: null }, LIVE), false);
  assert.equal(isOrderedLiveStatus({ ...LIVE, expiresAt: later.expiresAt }, LIVE), false);
});

test("unavailable observations cannot replace a retained ordering fence", () => {
  const fence = { ...LIVE, checkedAt: "2026-10-19T00:00:10.000Z", expiresAt: "2026-10-19T00:01:10.000Z", broadcastKey: KEY_B };
  assert.equal(isOrderedLiveStatus(unknownLiveStatus(), fence), true);
  // Unknown/expiry/hidden clear current display and consent, not this watermark.
  for (const unavailable of [unknownLiveStatus(), null]) {
    assert.equal(canActivateLiveStatus(unavailable, KEY_B, true, NOW), false);
    assert.equal(isOrderedLiveStatus(LIVE, fence), false);
  }
  const offline = { ...fence, state: "offline" as const, broadcastKey: null };
  assert.equal(isOrderedLiveStatus(LIVE, offline), false);
});

test("activation uses the latest accepted identity, not stale rendered markup", () => {
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, NOW), true);
  assert.equal(canActivateLiveStatus({ ...LIVE, broadcastKey: KEY_B }, KEY_A, true, NOW), false);
  assert.equal(canActivateLiveStatus(LIVE, KEY_B, true, NOW), false);
  assert.equal(canActivateLiveStatus(LIVE, null, true, NOW), false);
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, false, NOW), false);
  assert.equal(canActivateLiveStatus({ ...LIVE, state: "offline", broadcastKey: null }, KEY_A, true, NOW), false);
});

test("activation rechecks wall-clock expiry even before an expiry timer can execute", () => {
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, Date.parse(EXPIRES_AT) - 1), true);
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, Date.parse(EXPIRES_AT)), false);
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, Date.parse(EXPIRES_AT) + 1), false);
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, Date.parse(CHECKED_AT) - 5_001), false);
  assert.equal(canActivateLiveStatus(LIVE, KEY_A, true, Number.NaN), false);
});

test("only the approved canonical channel and exact approved current parent can create a player URL", () => {
  const player = new URL(twitchPlayerUrl(CHANNEL, ["mochirii.com", "approved-preview.vercel.app"], "mochirii.com")!);
  assert.equal(player.origin, "https://player.twitch.tv");
  assert.equal(player.pathname, "/");
  assert.deepEqual([...player.searchParams], [
    ["channel", "mochiriiguild"], ["parent", "mochirii.com"], ["autoplay", "false"], ["muted", "true"],
  ]);
  assert.ok(twitchPlayerUrl(CHANNEL, ["approved-preview.vercel.app"], "approved-preview.vercel.app"));
  assert.equal(twitchPlayerUrl(CHANNEL, ["mochirii.com"], "unapproved-preview.vercel.app"), null);
  assert.equal(twitchPlayerUrl(CHANNEL, ["*.vercel.app"], "unapproved-preview.vercel.app"), null);
  assert.equal(twitchPlayerUrl(CHANNEL, ["https://mochirii.com"], "mochirii.com"), null);
  assert.equal(twitchPlayerUrl(CHANNEL, ["mochirii.com:443"], "mochirii.com"), null);
  assert.equal(twitchPlayerUrl(CHANNEL, [], "mochirii.com"), null);
  assert.equal(twitchPlayerUrl(CHANNEL, ["mochirii.com"], "MOCHIRII.COM"), null);
  for (const channel of [
    "https://www.twitch.tv/other", "https://www.twitch.tv/mochiriiguild?tracking=1",
    "https://www.twitch.tv/mochiriiguild/", "http://www.twitch.tv/mochiriiguild",
    "https://www.twitch.tv.evil.invalid/mochiriiguild",
  ]) {
    assert.equal(isApprovedTwitchChannel(channel), false);
    assert.equal(twitchPlayerUrl(channel, ["mochirii.com"], "mochirii.com"), null);
  }
});

test("the player requires a measured 400 by 300 area without rounding up", () => {
  assert.equal(meetsTwitchPlayerMinimum(400, 300), true);
  assert.equal(meetsTwitchPlayerMinimum(1_024, 576), true);
  for (const [width, height] of [[399.99, 300], [400, 299.99], [0, 300], [400, 0], [Number.NaN, 300], [400, Infinity]]) {
    assert.equal(meetsTwitchPlayerMinimum(width, height), false);
  }
});
