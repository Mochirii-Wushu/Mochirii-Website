import assert from "node:assert/strict";
import { chromium } from "playwright";

// The disposable Next harness renders the unmodified member component.
// Keep authentication in the browser context's memory and all traffic on loopback.
const web = "http://127.0.0.1:8796";

async function memberContext(browser, user, width, api, publicKey) {
  const context = await browser.newContext({
    viewport: { width, height: 860 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
    storageState: {
      cookies: [],
      origins: [{
        origin: web,
        localStorage: [{ name: "sb-127-auth-token", value: JSON.stringify(user.session) }],
      }],
    },
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin === web) return route.continue();
    if (target.origin !== api || target.pathname !== "/functions/v1/mochi-cakes") return route.abort();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": web,
        "access-control-allow-methods": "POST",
        "access-control-allow-headers": "authorization, apikey, x-client-info, content-type",
      } });
    }
    if (request.method() !== "POST") return route.abort();
    const authorization = request.headers().authorization;
    if (authorization !== "Bearer " + user.jwt) return route.abort();
    // The production origin check is exercised by the real handler. This transport
    // adapter only maps the local test page to the local, approval-free entrypoint.
    const response = await fetch(api + "/functions/v1/mochi-cakes-stage", {
      method: "POST", redirect: "error",
      headers: { authorization, origin: "https://mochirii.com", apikey: publicKey, "content-type": "application/json" },
      body: request.postData(), signal: AbortSignal.timeout(10000),
    });
    return route.fulfill({ status: response.status, headers: {
      "access-control-allow-origin": web,
      "cache-control": "private, no-store",
      "content-type": "application/json",
    }, body: await response.text() });
  });
  return context;
}

export async function testContributionBrowser({ api, publicKey, owner, reviewer, registrar, witness,
  corrector, memberKey, witnessKey, wallet }) {
  const browser = await chromium.launch({ headless: true });
  const accounts = [registrar, owner, witness, reviewer, corrector];
  try {
    const pages = await Promise.all(accounts.map(async (user, index) => {
      const context = await memberContext(browser, user, index % 2 ? 390 : 1440, api, publicKey);
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      await page.goto(web + "/perks/how-it-works");
      await page.locator(".jade-contributions").waitFor();
      return page;
    }));
    const [record, submit, confirm, review, correct] = pages;
    const press = (page, name) => page.getByRole("button", { name, exact: true }).press("Enter");
    const refresh = async page => {
      await press(page, "Refresh");
      await page.locator(".jade-contributions").getByRole("button", { name: "Refresh" }).waitFor();
    };
    await record.locator('select[name="kind"]').selectOption("mentoring");
    await record.locator('input[name="reference"]').fill("MENTOR-01");
    await record.locator('input[name="memberKey"]').fill(memberKey);
    await record.locator('input[name="witnessKey"]').fill(witnessKey);
    await press(record, "Register contribution");
    await record.getByText("Ready to submit", { exact: true }).waitFor();
    await refresh(submit);
    await press(submit, "Submit contribution");
    await press(submit, "Send for review");
    await submit.getByText("Waiting for newcomer confirmation", { exact: true }).waitFor();
    await refresh(confirm);
    await press(confirm, "Confirm mentoring");
    await press(confirm, "Confirm help");
    await confirm.getByText("Waiting for review", { exact: true }).waitFor();
    await refresh(review);
    await press(review, "Approve");
    await press(review, "Award Cakes");
    await review.getByText("Cakes awarded", { exact: true }).waitFor();
    assert.equal((await wallet(owner)).account.balance, 5);
    await refresh(correct);
    await press(correct, "Correct credit");
    await correct.locator(".jade-contributions select").selectOption("error");
    await press(correct, "Confirm correction");
    await correct.getByText("Credit corrected", { exact: true }).waitFor();
    assert.equal((await wallet(owner)).account.balance, 0);
    for (const page of pages) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log("PASS Five independently authenticated browsers registered, submitted, confirmed, approved and corrected mentoring");
  } finally {
    await browser.close();
  }
}

export async function testMemberBrowser({ api, publicKey, member, wallet, redeem, suspend }) {
  const browser = await chromium.launch({ headless: true });
  const failed = [];
  try {
    for (const width of [1440, 390]) {
      const user = await member("approved", 100);
      const context = await memberContext(browser, user, width, api, publicKey);
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on("pageerror", () => failed.push("page error"));
      const button = (name) => page.getByRole("button", { name, exact: true });
      const collection = web + "/account/collection";
      try {
        await page.goto(web + "/perks/rewards/set-spring-lotus");
        await button("Review redemption").press("Enter");
        await button("Confirm redemption").press("Enter");
        await page.getByText("Spring Lotus is in your collection.", { exact: true }).waitFor();
        assert.equal((await wallet(user)).account.balance, 25);
        for (const id of ["tea-toast", "plum-wink", "lantern-guide"]) await wallet(user, redeem(id));
        await page.goto(collection);
        await page.getByText("15 Cakes", { exact: true }).first().waitFor();
        for (const name of ["Tea Toast", "Plum Wink", "Lantern Guide"]) {
          await button("Equip " + name).press("Enter");
          await button("Remove " + name).waitFor();
        }
        const equipped = (await wallet(user)).account.equipped;
        assert.deepEqual(equipped, { sticker: "tea-toast", "sticker-2": "plum-wink", "sticker-3": "lantern-guide" });
        await page.reload();
        await page.getByText("10 of 10 owned · 3/3 stickers", { exact: true }).waitFor();
        const display = page.getByRole("checkbox", { name: "Allow my equipped artwork to appear on my profile" });
        assert.equal(await display.isChecked(), false);
        await display.check();
        await button("Save display preference").click();
        await page.getByText("Display preference saved.", { exact: true }).waitFor();
        assert.equal((await wallet(user)).account.publicDisplay, true);
        await display.uncheck();
        await button("Save display preference").click();
        await button("Save display preference").waitFor();
        await page.getByText("Display preference saved.", { exact: true }).waitFor();
        assert.equal((await wallet(user)).account.publicDisplay, false);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.goto(web + "/account");
        await page.locator("#account-cakes .jade-balance").waitFor();
        assert.equal(await page.locator("#profileForm").count(), 0);
        const editor = web + "/account/profile";
        await page.goto(editor);
        const profile = page.getByRole("region", { name: "Your Mochi Cakes profile" });
        await profile.waitFor();
        assert.equal(await profile.locator(".jade-sticker").count(), 3);
        assert.equal(await profile.getByRole("link", { name: "Manage your collection" }).getAttribute("href"), "/account/collection");
        await profile.getByRole("button", { name: "Edit profile" }).press("Enter");
        await profile.getByRole("textbox", { name: "Display alias" }).fill("Jade Traveller");
        await profile.getByRole("textbox", { name: "Bio", exact: true }).fill("I help with guild guides.");
        const uid = profile.getByRole("textbox", { name: "WWM UID (optional)" });
        await uid.fill("００１２３４５６７８９");
        await profile.getByRole("checkbox", { name: "Share with verified guild members" }).check();
        await profile.getByRole("checkbox", { name: "Equipped artwork" }).check();
        await profile.getByRole("button", { name: "Save and share" }).press("Enter");
        const shared = profile.getByRole("link", { name: "View shared profile" });
        await shared.waitFor();
        const href = await shared.getAttribute("href");
        assert.match(href, /^\/account\/profile#[a-f0-9-]{36}$/u);
        await page.goto(web + href);
        const card = page.getByRole("region", { name: "Shared guild profile" });
        await card.waitFor();
        assert.equal(await card.locator(".jade-sticker").count(), 3);
        assert.equal(await card.getByText("I help with guild guides.").count(), 0);
        assert.equal(await page.locator(".jade-balance, .jade-ledger").count(), 0);
        assert.equal(await card.getByText(/00123456789/).count(), 0);
        assert.equal(await page.locator(".jade-member-card input[id$='-uid']").count(), 0);
        await page.goto(editor);
        const stale = await context.newPage();
        await stale.goto(editor);
        await stale.getByRole("button", { name: "Edit profile" }).press("Enter");
        await stale.getByRole("button", { name: "Save and share" }).waitFor();
        const staleUid = stale.getByRole("textbox", { name: "WWM UID (optional)" });
        assert.equal(await staleUid.inputValue(), "00123456789");
        await staleUid.fill("9999");
        await stale.getByRole("textbox", { name: "Display alias" }).fill("New Alias");
        await profile.getByRole("button", { name: "Stop sharing" }).press("Enter");
        await shared.waitFor({ state: "detached" });
        await stale.getByRole("button", { name: "Save and share" }).press("Enter");
        await stale.getByRole("alert").filter({ hasText: "Your profile or links changed" }).waitFor();
        await stale.close();
        await page.goto(web + href);
        await page.getByText(/This profile is unavailable/).waitFor();
        assert.equal(await card.count(), 0);
        await page.goto(collection);
        await button("Remove Tea Toast").waitFor();
        await suspend(user);
        await button("Remove Tea Toast").click();
        await page.getByText("with a verified guild account to see your collection.", { exact: false }).waitFor();
        assert.equal(await button("Remove Tea Toast").count(), 0);
        assert.equal(await page.locator(".jade-balance").count(), 0);
        console.log("PASS Browser member flow at " + width + "px, including eligibility loss");
      } finally {
        await context.close();
      }
    }
    assert.equal(failed.length, 0);
  } finally {
    await browser.close();
  }
}
