// Exercise built links and history in isolation. Never send a test visitor to a live service.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { SOCIAL_HOST, FORUMS_HOST } from "./lib/public-urls.mjs";

const [, , base, mode] = process.argv;
assert(/^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(base) && ["ordinary", "review"].includes(mode),
  "Pass the loopback origin of the built site and either ordinary or review.");
const review = mode === "review";
const targets = [
  ["social-host", review ? "/social" : SOCIAL_HOST, "Mōchirīī Social"],
  ["forums-host", review ? "/forums" : FORUMS_HOST, "Mōchirīī Forums"],
  ["games/mochi-pets", "/games/mochi-pets", "Mochi Pets"],
  ["shop", "/shop", "Mochirii Cosmetics"],
];
const browser = await chromium.launch();
try {
  for (const width of [1440, 768, 390, 320]) {
    const mobile = width < 1000;
    const context = await browser.newContext({
      viewport: { width, height: 900 }, baseURL: base, hasTouch: mobile,
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    const failures = [];
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (review || route.request().isNavigationRequest()) failures.push("unexpected external request");
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => failures.push(e.name));
    const menu = page.locator(mobile ? "#mobile-menu" : "#nav-menu-guild");
    const open = async () => {
      await page.locator(".nav .guild-language select").waitFor({ state: "attached" });
      if (mobile) await page.locator("#menu-btn").tap();
      else await page.locator('[aria-controls="nav-menu-guild"]').press("ArrowDown");
      await menu.waitFor({ state: "visible" });
      if (mobile) await menu.locator("button[data-close]:focus").waitFor();
    };
    const footprint = async () => page.evaluate(() =>
      [".site-header", ".brand-name", ".site-footer"].map(selector => {
        const style = getComputedStyle(document.querySelector(selector));
        return [style.backgroundImage, style.backgroundColor, style.color, style.fontFamily,
          style.fontSize, style.padding, style.borderTop, style.lineHeight];
      }));
    await page.goto("/");
    const shell = await footprint();
    await open();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await page.locator(mobile ? "#menu-btn:focus" : '[aria-controls="nav-menu-guild"]:focus').waitFor();
    for (const [key, href, title] of targets) {
      const grouped = mobile || key !== "shop";
      if (grouped) await open();
      const link = (grouped ? menu : page.locator(".nav")).locator('a[data-nav="' + key + '"]');
      assert.equal(await link.getAttribute("href"), href);
      if (!href.startsWith("/")) {
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden" });
        continue;
      }
      if (mobile) await link.tap();
      else await link.press("Enter");
      await page.waitForURL(base + href);
      await menu.waitFor({ state: "hidden" });
      await page.locator(".guild-arrival").waitFor();
      await page.goBack();
      await page.waitForURL(base + "/");
      await page.goForward();
      await page.waitForURL(base + href);
      assert.equal((await page.reload()).status(), 200);
      await page.locator(".guild-arrival").waitFor();
      assert.equal(await page.locator("h1").innerText(), title);
      assert.equal(await page.locator(".guild-arrival__status").textContent(), "Coming Soon");
      if (key === "shop") {
        assert.equal(await page.locator("main a").count(), 1);
        assert.equal(await page.locator("main a").getAttribute("href"), "/");
        assert.equal(await page.locator(".guild-arrival__description").textContent(), "The Mochirii Cosmetics store is coming soon.");
      }
      assert.equal(await page.locator("main :is(iframe, form, canvas)").count(), 0);
      assert.equal(await page.locator('header a[aria-current="page"][data-nav="' + key + '"]').count() >= 1, true);
      assert.deepEqual(await footprint(), shell);
      assert.deepEqual(await page.locator("footer a").evaluateAll(links => links.map(a => a.getAttribute("href"))),
        ["/privacy", "/meta-data-deletion", "mailto:support@mochirii.com"]);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator(".guild-arrival__home").click();
      await page.waitForURL(base + "/");
    }
    if (!review) {
      assert.equal((await page.goto("/forums")).status(), 404);
      await page.goto("/social");
      await page.locator('main a[href="' + SOCIAL_HOST + '"]').first().waitFor();
    }
    assert.deepEqual(failures, []);
    await context.close();
    console.log(mode, width, "guild navigation and return paths passed");
  }
} finally {
  await browser.close();
}
