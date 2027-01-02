import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { mkdir, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { OFFICIAL_GUILD_PROFILES, SITE_ORIGIN } from "./lib/public-urls.mjs";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log("Usage: node scripts/smoke-home-twitch-live.mjs [--component-fixture [--screenshots] | --navigation-only] [--base-url http://127.0.0.1:8767]");
  process.exit(0);
}
const argument = args.find((value) => value.startsWith("--base-url="))?.slice(11)
  || (args.includes("--base-url") ? args[args.indexOf("--base-url") + 1] : undefined);
const componentFixture = args.includes("--component-fixture");
const navigationOnly = args.includes("--navigation-only");
const screenshots = args.includes("--screenshots");
if (componentFixture && navigationOnly) throw new Error("Choose either component fixtures or integrated navigation checks.");
if (screenshots && !componentFixture) throw new Error("Screenshot capture is restricted to browser-local component fixtures.");
const baseUrl = new URL(argument || process.env.SMOKE_BASE_URL || "http://127.0.0.1:8767");
if (baseUrl.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(baseUrl.hostname)
  || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash || baseUrl.pathname !== "/") {
  throw new Error("Homepage stream smoke requires a local HTTP application origin.");
}

// Browser requests retain the approved parent origin. Only its transport is
// rewritten to loopback; status and player responses are synthetic fixtures.
const ORIGIN = SITE_ORIGIN;
const CHANNEL = OFFICIAL_GUILD_PROFILES.find((profile) => profile.id === "twitch")?.href;
const CLOCK_START = "2026-10-19T00:00:00.000Z";
const KEY_A = "1155d6ef8ad595090ba7f9bd04b891091ae0cdc34826206ddd7778ef02328e56";
const KEY_B = "6aa07e1aee0feac19feb6f1c609a0ce2baf29b15e504384dcf0542cdcda29239";
const TWITCH_HOSTS = ["twitch.tv", "twitchcdn.net", "ttvnw.net", "jtvnw.net"];
const componentDocument = componentFixture ? await buildComponentDocument() : null;
const browser = await chromium.launch({ headless: true });
const failures = [];
let scenarios = 0;

async function buildComponentDocument() {
  const appDirectory = new URL("../apps/web/", import.meta.url);
  const appRequire = createRequire(new URL("package.json", appDirectory));
  // Use the installed platform binary without writing a fixture bundle to disk.
  const binary = appRequire.resolve(`@esbuild/${process.platform}-${process.arch}/${process.platform === "win32" ? "esbuild.exe" : "bin/esbuild"}`);
  const contents = `import {createRoot} from "react-dom/client";
        import {HomeTwitchLive} from "./components/HomeTwitchLive";
        import {HomeDocumentBoundary} from "./components/HomeDocumentBoundary";
        const home=location.pathname==="/";
        const root=createRoot(document.getElementById("fixture"));
        window.unmountHomeTwitchFixture=()=>root.unmount();
        root.render(
          <HomeDocumentBoundary pathname={location.pathname}>
            <main className="page-main"><div className="container">
              {home ? <HomeTwitchLive channelUrl={${JSON.stringify(CHANNEL)}} parentHosts={[${JSON.stringify(new URL(ORIGIN).hostname)}]}/> : <h1>Fixture destination</h1>}
            </div></main><footer><a href="/privacy">Privacy</a></footer>
          </HomeDocumentBoundary>);`;
  const bundle = execFileSync(binary, [
    "--loader=tsx", "--bundle", "--platform=browser", "--format=iife", "--target=es2022",
    "--jsx=automatic", '--define:process.env.NODE_ENV="production"',
  ], { cwd: fileURLToPath(appDirectory), input: contents, encoding: "utf8", maxBuffer: 4_194_304, timeout: 20_000 });
  const styles = await Promise.all([
    "tokens-base.css", "shared-ui.css", "public-home-visual.css", "public-home-twitch.css",
  ].map((file) => readFile(new URL(`app/styles/${file}`, appDirectory), "utf8")));
  // Pause only React's browser scheduling queues to expose a genuine queued-
  // render race. The component, its setters, fetch and promises stay unmodified.
  const scheduler = `(()=>{
    let paused=false; const waiting=[]; const enqueue=window.queueMicrotask.bind(window);
    const dispatch=callback=>paused?waiting.push(callback):callback();
    window.queueMicrotask=callback=>dispatch(()=>enqueue(callback));
    const NativeChannel=window.MessageChannel;
    window.MessageChannel=class extends NativeChannel {
      constructor(){super(); let listener=null; const port=this.port1;
        Object.defineProperty(port,"onmessage",{configurable:true,get:()=>listener,set:value=>{
          listener=value; port.addEventListener("message",event=>dispatch(()=>listener?.call(port,event))); port.start();
        }});
      }
    };
    window.pauseFixtureRender=()=>{paused=true;};
    window.pendingFixtureRender=()=>waiting.length;
    window.resumeFixtureRender=()=>{paused=false; for(const callback of waiting.splice(0))callback();};
  })();`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join("\n")}</style></head><body data-page="home"><div id="fixture"></div><script>${scheduler}</script><script>${bundle.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}

async function until(check, message, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() >= deadline) throw new Error(message);
    await delay(10);
  }
}

async function openFixture(mode, { routePath = "/", ageMs = 0 } = {}) {
  const context = await browser.newContext({ viewport: { width: 1_440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const fixture = {
    mode, ageMs, broadcastKey: KEY_A, body: null, lastBody: null, requests: [], active: new Set(), maxActive: 0, documents: [],
    aborted: 0, playerRequests: [], blockedPlayer: false, externalViews: [], unexpectedTwitch: [], pending: new Map(), errors: [], closing: false,
  };
  const isStatus = (request) => request.url() === `${ORIGIN}/api/twitch/live`;
  page.on("request", (request) => {
    if (!isStatus(request)) return;
    fixture.active.add(request);
    fixture.maxActive = Math.max(fixture.maxActive, fixture.active.size);
  });
  page.on("requestfinished", (request) => fixture.active.delete(request));
  page.on("requestfailed", (request) => {
    if (isStatus(request) && /ABORTED|abort/i.test(request.failure()?.errorText || "")) fixture.aborted += 1;
    fixture.active.delete(request);
    fixture.pending.get(request)?.();
  });
  page.on("pageerror", (error) => fixture.errors.push(error.message));
  page.on("response", (response) => {
    if (response.request().resourceType() === "document" && new URL(response.url()).origin === ORIGIN) {
      fixture.documents.push({ path: new URL(response.url()).pathname, csp: response.headers()["content-security-policy"] || "" });
    }
  });
  page.on("console", (message) => {
    if (/hydration|hydrated|did not match|server rendered|Minified React error/i.test(message.text())) {
      fixture.errors.push(message.text());
    }
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (isStatus(request)) {
      fixture.requests.push({ at: await page.evaluate(() => Date.now()), mode: fixture.mode });
      if (fixture.mode === "hold") {
        await new Promise((resolve) => fixture.pending.set(request, resolve));
        fixture.pending.delete(request);
        if (fixture.closing || request.failure()) return;
      }
      const now = await page.evaluate(() => Date.now());
      const state = ["live", "offline"].includes(fixture.mode) ? fixture.mode : "unknown";
      const checkedAt = now - (fixture.mode === "stale" ? 60_000 : fixture.ageMs);
      const body = fixture.body ?? (fixture.mode === "stale"
        ? { schemaVersion: 2, state: "live", checkedAt: new Date(checkedAt).toISOString(), expiresAt: new Date(checkedAt + 60_000).toISOString(), broadcastKey: fixture.broadcastKey }
        : state === "unknown"
          ? { schemaVersion: 2, state, checkedAt: null, expiresAt: null, broadcastKey: null }
          : { schemaVersion: 2, state, checkedAt: new Date(checkedAt).toISOString(), expiresAt: new Date(checkedAt + 60_000).toISOString(), broadcastKey: state === "live" ? fixture.broadcastKey : null });
      fixture.lastBody = body;
      await route.fulfill({ status: fixture.mode === "error" ? 503 : 200, contentType: "application/json", body: JSON.stringify(body) });
    } else if (url.origin === "https://player.twitch.tv") {
      fixture.playerRequests.push(url.href);
      if (fixture.blockedPlayer) await route.abort("blockedbyclient");
      else await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Local player fixture</title>" });
    } else if (url.href === CHANNEL && fixture.blockedPlayer) {
      fixture.externalViews.push(url.href);
      await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Local external viewing fixture</title>" });
    } else if (url.origin === ORIGIN) {
      if (componentDocument) {
        await route.fulfill({ status: 200, contentType: "text/html", body: componentDocument });
        return;
      }
      const headers = { ...request.headers() };
      delete headers.host;
      const response = await route.fetch({ url: new URL(url.pathname + url.search, baseUrl).href, headers, maxRedirects: 0 });
      await route.fulfill({ response });
    } else {
      if (TWITCH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
        fixture.unexpectedTwitch.push(url.origin);
      }
      await route.abort();
    }
  });
  try {
    if (!navigationOnly) {
      await page.clock.install({ time: new Date(Date.parse(CLOCK_START) - 1_000) });
      await page.clock.pauseAt(CLOCK_START);
    }
    const response = await page.goto(new URL(routePath, ORIGIN).href, { waitUntil: "domcontentloaded", timeout: 60_000 });
    assert.equal(response?.status(), 200, "local homepage did not return HTTP 200");
    if (routePath === "/") {
      await until(() => fixture.requests.length > 0, "enabled homepage did not request live status");
      if (mode !== "hold") await until(() => fixture.active.size === 0, "initial status did not settle");
    }
    if (!navigationOnly) await page.clock.runFor(5);
    return { context, page, fixture };
  } catch (error) {
    await closeFixture({ context, fixture });
    throw error;
  }
}

async function closeFixture({ context, fixture }) {
  fixture.closing = true;
  for (const release of fixture.pending.values()) release();
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await context.close();
}

async function run(name, mode, inspect, options) {
  let view;
  try {
    view = await openFixture(mode, options);
    await inspect(view);
    assert.equal(view.fixture.maxActive, navigationOnly ? 0 : 1, "status requests overlapped or disabled feature made a request");
    assert.deepEqual(view.fixture.errors, [], "browser runtime or hydration errors occurred");
    assert.deepEqual(view.fixture.unexpectedTwitch, [], "unexpected Twitch resource was requested");
    scenarios += 1;
    console.log(`[home-twitch] ${name}: passed`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  } finally {
    if (view) await closeFixture(view);
  }
}

const card = (page) => page.locator(".home-twitch");
const iframe = (page) => page.locator(".home-twitch iframe");
const watchHere = (page) => page.getByRole("button", { name: "Watch here", exact: true });
async function expectLive(page) {
  await until(async () => await card(page).count() === 1, "fresh live section did not appear");
  await until(async () => await watchHere(page).count() === 1, "desktop player activation was unavailable");
}
async function activate(page) {
  await watchHere(page).focus();
  await page.keyboard.press("Enter");
  await page.clock.runFor(1);
  await until(async () => await iframe(page).count() === 1, "keyboard activation did not mount the player");
}
async function pollAgain({ page, fixture }, milliseconds = 30_001) {
  const previousCount = fixture.requests.length;
  await page.clock.runFor(milliseconds);
  await until(() => fixture.requests.length === previousCount + 1, "next status poll did not occur exactly once");
  if (fixture.mode !== "hold") await until(() => fixture.active.size === 0, "status response did not settle");
  await page.clock.runFor(1);
}
async function setVisibility(page, state, dispatch = true) {
  await page.evaluate(({ state, dispatch }) => {
    if (state === "visible") delete document.visibilityState;
    else Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    if (dispatch) document.dispatchEvent(new Event("visibilitychange"));
  }, { state, dispatch });
}
async function recheckVisible({ page, fixture }) {
  const count = fixture.requests.length;
  await setVisibility(page, "hidden");
  await setVisibility(page, "visible");
  await until(() => fixture.requests.length === count + 1 && fixture.active.size === 0, "visible recheck did not settle");
  await page.clock.runFor(1);
}
async function reflow(page) {
  const geometry = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
  assert.ok(geometry.width <= geometry.viewport + 1, `document overflowed ${geometry.viewport}px viewport`);
}

async function captureCard(page, filename) {
  if (!screenshots) return;
  const directory = new URL("../.artifacts/operations/home-twitch-live/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await card(page).screenshot({ path: fileURLToPath(new URL(filename, directory)) });
}

try {
  if (!navigationOnly) {
  await run("offline leaves no section or player", "offline", async ({ page, fixture }) => {
    assert.equal(await card(page).count(), 0);
    assert.equal(await iframe(page).count(), 0);
    assert.equal(fixture.playerRequests.length, 0);
  });

  await run("live activation, parent binding, responsive reflow and reduced motion", "live", async ({ page, fixture }) => {
    await expectLive(page);
    assert.equal(await iframe(page).count(), 0);
    assert.equal(fixture.playerRequests.length, 0, "Twitch was requested before activation");
    assert.equal(await page.locator('link[rel="preconnect"][href*="twitch"],link[rel="dns-prefetch"][href*="twitch"],script[src*="twitch"],img[src*="twitch"]').count(), 0);
    await captureCard(page, "component-fixture-live-desktop.png");
    for (const width of [320, 360, 390, 430, 768, 1_024, 1_440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.clock.runFor(1);
      const areaWidth = await page.locator("#homeTwitchPlayer").evaluate((element) => element.getBoundingClientRect().width);
      await until(async () => await watchHere(page).count() === (areaWidth >= 400 ? 1 : 0), "activation did not follow available inner width");
      assert.equal(await page.getByRole("link", { name: "Watch on Twitch", exact: true }).getAttribute("href"), CHANNEL);
      assert.equal(await iframe(page).count(), 0);
      await reflow(page);
      if (width === 390) await captureCard(page, "component-fixture-live-phone.png");
    }
    await page.addStyleTag({ content: "html{font-size:200%!important}" });
    await page.setViewportSize({ width: 768, height: 1_024 });
    await page.clock.runFor(1);
    await reflow(page);
    assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
    await page.setViewportSize({ width: 1_440, height: 900 });
    await page.clock.runFor(1);
    await activate(page);
    const rectangle = await iframe(page).boundingBox();
    assert.ok(rectangle && rectangle.width >= 400 && rectangle.height >= 300, "mounted player was below Twitch's 400x300 minimum");
    await until(() => fixture.playerRequests.length === 1, "explicit player request was not observed");
    const playerUrl = new URL(fixture.playerRequests[0]);
    assert.equal(playerUrl.searchParams.get("parent"), "mochirii.com");
    assert.equal(playerUrl.searchParams.get("channel"), "mochiriiguild");
    assert.equal(playerUrl.searchParams.get("muted"), "true");
    assert.equal(await iframe(page).getAttribute("allowfullscreen"), "");
    await page.getByRole("button", { name: "Close player", exact: true }).press("Enter");
    await until(async () => await iframe(page).count() === 0, "close did not remove player");
  });

  await run("offline removes playback and a later broadcast needs fresh activation", "live", async ({ page, fixture }) => {
    await expectLive(page);
    await activate(page);
    fixture.mode = "offline";
    await page.clock.runFor(30_001);
    await until(async () => await card(page).count() === 0, "offline poll did not remove card and player");
    fixture.mode = "live";
    await page.clock.runFor(30_001);
    await expectLive(page);
    assert.equal(await iframe(page).count(), 0, "activation persisted into a later broadcast");
    assert.equal(fixture.playerRequests.length, 1);
  });

  await run("reload clears consent even when the broadcast identity is unchanged", "live", async ({ page, fixture }) => {
    await expectLive(page);
    await activate(page);
    await until(() => fixture.playerRequests.length === 1, "initial player request did not settle");
    const count = fixture.requests.length;
    await page.reload({ waitUntil: "domcontentloaded" });
    await until(() => fixture.requests.length === count + 1 && fixture.active.size === 0, "reload did not recheck status");
    if (!navigationOnly) await page.clock.runFor(5);
    await expectLive(page);
    assert.equal(fixture.lastBody.broadcastKey, KEY_A);
    assert.equal(await iframe(page).count(), 0, "reload restored earlier activation");
    assert.equal(fixture.playerRequests.length, 1, "reload requested Twitch without fresh consent");
  });

  await run("measured player boundary rejects subpixels and accepts exactly 400 by 300", "live", async ({ page, fixture }) => {
    await expectLive(page);
    const resize = async (width, height) => {
      await page.locator("#homeTwitchPlayer").evaluate((element, size) => {
        element.style.cssText = `inline-size:${size.width}px!important;block-size:${size.height}px!important;min-block-size:0!important;aspect-ratio:auto!important`;
      }, { width, height });
      await page.clock.runFor(1);
    };
    await resize(399.99, 300);
    await until(async () => await watchHere(page).count() === 0, "399.99px inner width offered an embedded player");
    assert.equal(await iframe(page).count(), 0);
    await resize(400, 299.99);
    await until(async () => await watchHere(page).count() === 1, "400px width did not offer activation");
    await watchHere(page).press("Enter");
    await page.clock.runFor(1);
    await until(async () => await page.getByRole("button", { name: "Close player", exact: true }).count() === 1, "height-boundary activation was not recorded");
    assert.equal(await iframe(page).count(), 0, "299.99px inner height mounted a player");
    assert.equal(fixture.playerRequests.length, 0);
    await page.getByRole("button", { name: "Close player", exact: true }).press("Enter");
    await resize(400, 300);
    await activate(page);
    const rectangle = await iframe(page).boundingBox();
    assert.equal(rectangle?.width, 400);
    assert.equal(rectangle?.height, 300);
    await until(() => fixture.playerRequests.length === 1, "exact minimum did not mount the player");
  });

  await run("blocked playback retains a keyboard-usable external viewing fallback", "live", async ({ context, page, fixture }) => {
    await expectLive(page);
    fixture.blockedPlayer = true;
    await activate(page);
    await until(() => fixture.playerRequests.length === 1, "blocked player request was not observed");
    const link = page.getByRole("link", { name: "Watch on Twitch", exact: true });
    assert.equal(await link.getAttribute("href"), CHANNEL);
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    await link.focus();
    const [external] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
    await external.waitForLoadState("domcontentloaded");
    assert.equal(external.url(), CHANNEL);
    assert.deepEqual(fixture.externalViews, [CHANNEL]);
    await external.close();
  });

  await run("same-key refresh retains playback; a live-to-live key change resets consent", "live", async (view) => {
    const { page, fixture } = view;
    await expectLive(page);
    await activate(page);
    const player = await iframe(page).elementHandle();
    await pollAgain(view);
    assert.equal(await iframe(page).evaluate((element, original) => element === original, player), true, "same broadcast replaced its player");
    assert.equal(fixture.playerRequests.length, 1);
    fixture.broadcastKey = KEY_B;
    await pollAgain(view);
    await expectLive(page);
    assert.equal(await iframe(page).count(), 0, "a different live identity retained consent");
    assert.equal(fixture.playerRequests.length, 1);
    await activate(page);
    await until(() => fixture.playerRequests.length === 2, "new broadcast did not require its own explicit activation");
  });

  await run("equal-time cached duplicate retains consent without extending original expiry", "live", async (view) => {
    const { page, fixture } = view;
    await expectLive(page);
    await activate(page);
    fixture.body = { ...fixture.lastBody };
    await pollAgain(view);
    assert.equal(await iframe(page).count(), 1);
    assert.equal(fixture.playerRequests.length, 1);
    await page.clock.runFor(30_001);
    await until(async () => await card(page).count() === 0, "duplicate response extended its original expiry");
  });

  for (const contradiction of ["identity", "state"]) {
    await run(`equal-time ${contradiction} contradiction fails closed`, "live", async (view) => {
      const { page, fixture } = view;
      await expectLive(page);
      await activate(page);
      fixture.body = contradiction === "identity"
        ? { ...fixture.lastBody, broadcastKey: KEY_B }
        : { ...fixture.lastBody, state: "offline", broadcastKey: null };
      await pollAgain(view);
      await until(async () => await card(page).count() === 0, "contradictory observation retained the section");
      assert.equal(fixture.playerRequests.length, 1);
      await page.clock.runFor(59_000);
      assert.equal(fixture.requests.length, 2, "contradictory observation skipped the failure backoff");
    });
  }

  await run("an older but unexpired identity cannot replace a newer accepted identity", "live", async (view) => {
    const { page, fixture } = view;
    await expectLive(page);
    const older = { ...fixture.lastBody };
    fixture.broadcastKey = KEY_B;
    await pollAgain(view);
    await expectLive(page);
    fixture.body = older;
    // Recheck before A's expiry: rejection must be ordering, not freshness.
    await recheckVisible(view);
    assert.ok(Date.parse(older.expiresAt) > await page.evaluate(() => Date.now()));
    assert.equal(await card(page).count(), 0, "fresh but older A replaced observed B");
    assert.equal(fixture.playerRequests.length, 0);
  });

  for (const unavailable of ["unknown", "hidden", "expiry"]) {
    await run(`ordering fence survives ${unavailable} without restoring consent`, "live", async (view) => {
      const { page, fixture } = view;
      await expectLive(page);
      const accepted = { ...fixture.lastBody };
      await activate(page);
      if (unavailable === "unknown") {
        fixture.mode = "unknown";
        await pollAgain(view);
      } else if (unavailable === "hidden") {
        await setVisibility(page, "hidden");
        await until(async () => await card(page).count() === 0, "hidden observation was not cleared");
      } else {
        fixture.mode = "hold";
        await page.clock.runFor(60_001);
        await until(async () => await card(page).count() === 0, "observation did not expire");
        // A corrected wall clock makes the old fixture fresh again. Only the
        // retained component-lifetime watermark can now reject it.
        await page.clock.setSystemTime(new Date(Date.parse(accepted.checkedAt) + 30_000));
      }
      fixture.mode = "live";
      fixture.body = {
        ...accepted, broadcastKey: KEY_B,
        checkedAt: new Date(Date.parse(accepted.checkedAt) - 1_000).toISOString(),
        expiresAt: new Date(Date.parse(accepted.expiresAt) - 1_000).toISOString(),
      };
      await recheckVisible(view);
      assert.ok(Date.parse(fixture.body.expiresAt) > await page.evaluate(() => Date.now()), "older fixture must still be fresh");
      assert.equal(await card(page).count(), 0, "unavailable state cleared the ordering fence");
      assert.equal(fixture.playerRequests.length, 1);
      fixture.body = null;
      fixture.broadcastKey = KEY_B;
      await recheckVisible(view);
      await expectLive(page);
      assert.equal(await iframe(page).count(), 0, "availability restored old consent");
    });
  }

  if (componentFixture) {
    await run("accepted B cannot be authorized by stale rendered A markup", "live", async (view) => {
      const { page, fixture } = view;
      await expectLive(page);
      await page.evaluate(() => window.pauseFixtureRender());
      fixture.broadcastKey = KEY_B;
      await pollAgain(view);
      await until(() => page.evaluate(() => window.pendingFixtureRender() > 0), "React render was not held after accepting B");
      assert.equal(await watchHere(page).count(), 1, "A's activation markup was not retained for the race");
      await watchHere(page).press("Enter");
      assert.equal(await iframe(page).count(), 0);
      assert.equal(fixture.playerRequests.length, 0, "stale A markup authorized a request for B");
      await page.evaluate(() => window.resumeFixtureRender());
      await page.clock.runFor(1);
      await expectLive(page);
      assert.equal(await iframe(page).count(), 0);
      await activate(page);
      await until(() => fixture.playerRequests.length === 1, "B did not become available for a fresh click");
    });
  }

  for (const unavailable of ["expired", "hidden"]) {
    await run(`action-time ${unavailable} check prevents requests before queued effects`, "live", async ({ page, fixture }) => {
      await expectLive(page);
      if (unavailable === "expired") await page.clock.setSystemTime(new Date(Date.parse(fixture.lastBody.expiresAt) + 1));
      else await setVisibility(page, "hidden", false);
      assert.equal(await watchHere(page).count(), 1, "stale markup was removed before the action-time check");
      await watchHere(page).press("Enter");
      assert.equal(await iframe(page).count(), 0);
      assert.equal(fixture.playerRequests.length, 0, "unavailable observation authorized a player request");
    });
  }

  await run("observation expiry wins over a pending poll", "live", async ({ page, fixture }) => {
    // This observation expires 35 seconds after it is received. Its next
    // poll begins at 30 seconds and remains pending at the expiry deadline.
    await expectLive(page);
    fixture.mode = "hold";
    await page.clock.runFor(30_001);
    await until(() => fixture.active.size === 1, "fixture did not hold the next poll");
    assert.equal(await card(page).count(), 1);
    await page.clock.runFor(5_000);
    await until(async () => await card(page).count() === 0, "live card outlived its original observation");
    assert.equal(fixture.active.size, 1, "pending request settled before the independent expiry check");
    await page.clock.runFor(3_001);
    await until(() => fixture.active.size === 0, "pending poll was not aborted at its deadline");
  }, { ageMs: 25_000 });

  await run("hidden-tab pause, pending abort and visible recheck", "live", async ({ page, fixture }) => {
    await expectLive(page);
    await activate(page);
    fixture.mode = "hold";
    await page.clock.runFor(30_001);
    await until(() => fixture.active.size === 1, "pending poll was not observed");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await until(() => fixture.active.size === 0, "hidden tab did not abort its pending request");
    const pausedCount = fixture.requests.length;
    await page.clock.runFor(90_000);
    assert.equal(fixture.requests.length, pausedCount, "hidden tab continued polling");
    assert.equal(await card(page).count(), 0);
    fixture.mode = "live";
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.runFor(1);
    await expectLive(page);
    assert.equal(fixture.requests.length, pausedCount + 1);
    assert.equal(await iframe(page).count(), 0, "backgrounding retained player activation");
  });

  for (const mode of ["unknown", "error", "stale"]) {
    await run(`${mode} hides the section and backs off for 60 seconds`, "live", async ({ page, fixture }) => {
      await expectLive(page);
      fixture.mode = mode;
      await page.clock.runFor(30_001);
      await until(async () => await card(page).count() === 0, "failed observation did not hide the live card");
      assert.equal(fixture.requests.length, 2);
      await page.clock.runFor(59_000);
      assert.equal(fixture.requests.length, 2, "failure was retried before the backoff");
      await page.clock.runFor(1_001);
      await until(() => fixture.requests.length === 3, "60-second retry did not occur");
      assert.equal(await card(page).count(), 0);
      assert.equal(fixture.playerRequests.length, 0);
    });
  }

  await run(`deadline and single-flight${componentFixture ? " with component-unmount cleanup" : ""}`, "hold", async ({ page, fixture }) => {
    await page.clock.runFor(7_900);
    assert.equal(fixture.active.size, 1);
    await page.clock.runFor(101);
    await until(() => fixture.active.size === 0, "8-second deadline did not abort the request");
    assert.ok(fixture.aborted >= 1, "deadline did not produce an aborted browser request");
    await page.clock.runFor(59_000);
    assert.equal(fixture.requests.length, 1);
    await page.clock.runFor(1_001);
    await until(() => fixture.requests.length === 2 && fixture.active.size === 1, "retry did not stay single-flight");
    if (componentFixture) {
      await page.evaluate(() => window.unmountHomeTwitchFixture());
      await until(() => fixture.active.size === 0, "component cleanup did not abort the pending request");
      assert.ok(fixture.aborted >= 2);
    }
  });
  }

  if (!componentFixture) {
    await run("Home document-CSP crossings and ordinary client navigation", "live", async ({ page, fixture }) => {
      const hydrate = async () => {
        await page.waitForLoadState("load");
        const pathname = new URL(page.url()).pathname;
        if (pathname !== "/") {
          await until(async () => await page.evaluate(() => document.body.dataset.page) === pathname.slice(1), `client route marker did not mount on ${pathname}`);
        }
        // The compact header stays sticky without a scroll-state attribute.
        for (const top of [96, 0]) {
          await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), top);
          await until(async () => page.locator("#site-header").evaluate((header, top) =>
            window.scrollY === top && Math.abs(header.getBoundingClientRect().top) < 1, top),
          "header lost its sticky position on " + pathname);
        }
        const guild = page.locator("#site-header").getByRole("button", { name: "Guild", exact: true });
        await until(async () => {
          await page.mouse.move(1, 1);
          await guild.hover();
          return await guild.getAttribute("aria-expanded") === "true";
        }, "hover disclosure did not hydrate on " + pathname);
        await page.keyboard.press("Escape");
        await until(async () => await guild.getAttribute("aria-expanded") === "false", "hover disclosure did not close");
        await guild.focus();
        await page.keyboard.press("Enter");
        await until(async () => await guild.getAttribute("aria-expanded") === "true", `navigation shell did not hydrate on ${pathname}`);
        await page.keyboard.press("Escape");
      };
      const navigate = async (selector, pathname) => {
        await page.locator(selector).focus();
        await page.keyboard.press("Enter");
        await until(() => new URL(page.url()).pathname === pathname, "navigation did not reach its destination");
        if (!navigationOnly) await page.clock.runFor(5);
      };
      const openGallery = async () => {
        const guild = page.locator("#site-header").getByRole("button", { name: "Guild", exact: true });
        await guild.focus();
        if (await guild.getAttribute("aria-expanded") !== "true") await page.keyboard.press("Enter");
        await navigate('#site-header .nav a[href="/gallery"]', "/gallery");
      };
      const documentPolicy = async (count, pathname) => {
        await until(() => fixture.documents.length >= count, "Home crossing retained the prior document");
        assert.equal(fixture.documents.length, count);
        const document = fixture.documents.at(-1);
        assert.equal(document.path, pathname);
        const frames = document.csp.split(";").find((directive) => directive.trim().startsWith("frame-src ")) || "";
        assert.equal(frames.includes("https://player.twitch.tv"), pathname === "/", "destination document has the wrong player policy");
      };

      await documentPolicy(1, "/gallery");
      await hydrate();
      await navigate('.site-footer a[href="/privacy"]', "/privacy");
      assert.equal(fixture.documents.length, 1, "ordinary non-Home navigation was converted to a document load");
      await openGallery();
      await hydrate();
      await navigate(".header-wrap > .brand", "/");
      await documentPolicy(2, "/");
      await hydrate();
      if (!navigationOnly) {
        await expectLive(page);
        await activate(page);
      }
      await openGallery();
      await documentPolicy(3, "/gallery");
      assert.equal(await iframe(page).count(), 0);
      await hydrate();
      await page.evaluate(() => history.pushState({}, "", "/"));
      await documentPolicy(4, "/");
      await hydrate();
      await page.evaluate(() => history.pushState({}, "", "/gallery"));
      await documentPolicy(5, "/gallery");
      if (navigationOnly) assert.equal(fixture.requests.length, 0, "default-disabled Home requested live status");
    }, { routePath: "/gallery" });
  }
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(`[home-twitch] ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Homepage stream ${componentFixture ? "component fixture" : "integrated"} smoke passed: ${scenarios} scenarios; external browser requests intercepted/blocked.`);
  if (componentFixture) console.log("Component source bundled only in memory; no Next server, app configuration, credentials or hosted/CSP acceptance.");
  console.log(navigationOnly
    ? "Default-disabled Next document navigation/CSP only; enabled and hosted Twitch acceptance remain separate."
    : "Visibility changes and 200% text zoom are synthetic; genuine live/offline hosted acceptance remains separate.");
}
