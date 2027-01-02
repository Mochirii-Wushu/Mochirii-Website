// Exercise built links and history in isolation. Never send a test visitor to a live service.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import roster from "../apps/web/public/data/leaders.json" with { type: "json" };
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

async function checkLeaderPortraits(page, mobile) {
  await page.locator("#leadersGrid article").first().waitFor();
  const cards = await page.locator("#leadersGrid article").evaluateAll(articles => articles.map(article => {
    const image = article.querySelector("img");
    const frame = image.getBoundingClientRect();
    const panel = article.querySelector(".leader-card__panel");
    const style = getComputedStyle(image);
    const source = new URL(image.src);
    return {
      name: panel.querySelector("h3").textContent.trim(),
      role: panel.querySelector(".badge-row").textContent.trim(),
      alt: image.alt, loading: image.loading, sizes: image.sizes,
      src: source.searchParams.get("url") || source.pathname,
      dimensions: [image.getAttribute("width"), image.getAttribute("height")],
      top: Math.round(frame.top), ratio: frame.width / frame.height,
      fit: style.objectFit, transform: style.transform,
      panelBelow: panel.getBoundingClientRect().top >= frame.bottom,
    };
  }));
  assert.equal(cards.length, 8);
  const rows = Object.values(Object.groupBy(cards, card => card.top));
  assert.deepEqual(rows.map(row => row.length), mobile ? Array(8).fill(1) : [3, 3, 2]);
  for (const [i, card] of cards.entries()) {
    const { name, role, alt, image } = roster.leaders[i];
    assert.deepEqual([card.name, card.role, card.alt], [name, role, alt]);
    assert(card.panelBelow && Math.abs(card.ratio - 0.75) < 0.01, role);
    assert.equal(card.fit, "contain");
    assert.equal(card.transform, "none");
    assert.equal(card.loading, "lazy");
    assert(card.sizes);
    if (["Vice Leader", "Steward", "Lotus Warden"].includes(role)) {
      const file = image.split("/").pop().replace(/\.webp$/, "");
      assert(card.src.startsWith("/_next/static/media/" + file + ".") && card.src.endsWith(".webp"), role);
    } else {
      assert.equal(card.src, image.slice(1));
    }
  }
  assert.deepEqual(cards[1].dimensions, ["1121", "2048"]);
}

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
    await page.goto("/leaders");
    await checkLeaderPortraits(page, mobile);
    // Follow the actual cross-page links. A valid fragment alone can leave its heading under the sticky header.
    for (const href of ["/ranks#rank-lotus-warden", "/leaders#leadersPanelNote", "/ranks#rank-kitoko"]) {
      const anchor = page.locator('main a[href="' + href + '"]').first();
      if (mobile) await anchor.tap();
      else await anchor.press("Enter");
      await page.waitForURL(base + href);
      const fragment = new URL(page.url()).hash;
      await page.locator(fragment).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(id => {
        const target = document.querySelector(id + " h3") || document.querySelector(id);
        const box = target.getBoundingClientRect();
        return box.top >= document.querySelector(".site-header").getBoundingClientRect().bottom && box.bottom <= innerHeight;
      }, fragment, { timeout: 3000 });
    }

    let frames = 0;
    await page.route("https://open.spotify.com/embed/**", route => {
      frames++;
      return route.fulfill({ contentType: "text/html", body: "<p>Offline fixture</p>" });
    });
    await page.goto("/spotify");
    const card = page.locator(".spotify-embed").first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    assert.match(await card.locator("a").getAttribute("href"), /^https:\/\/open\.spotify\.com\/\w+\/\w+$/);
    assert.equal(frames, 0);
    assert.equal(await page.locator(".spotify-embed iframe").count(), 0);
    const button = card.getByRole("button");
    if (review || await card.evaluate(el => el.clientWidth < 280)) {
      assert.equal(await button.count(), 0);
    } else {
      const frame = page.waitForResponse("https://open.spotify.com/embed/**");
      await button.press("Enter");
      await card.locator("iframe").waitFor();
      assert.equal((await frame).status(), 200);
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      await button.press("Space");
      assert.equal(await card.locator("iframe").count(), 0);
      assert.equal(frames, 1);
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
