// Offline projection from the same production-mode Next build used for protected review.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { chromium } from "playwright";
import { SITE_ORIGIN, SOCIAL_HOST, FORUMS_HOST, DISCORD_INVITE_URL, HEADER_GUILD_PROFILES } from "./lib/public-urls.mjs";

const [build, target, ...extra] = process.argv.slice(2);
assert(build && target && !extra.length, "Usage: node scripts/stage-guild-maintenance.mjs BUILD_ID .artifacts/operations/<review>/maintenance");
const out = resolve(target);
assert(/[\\\/]\.artifacts[\\\/]operations[\\\/][a-z0-9-]+[\\\/]maintenance(?:-[a-z0-9-]+)?$/.test(out));
assert(!existsSync(out) && realpathSync.native(dirname(out)) === dirname(out), "Use a new directory under a real operations folder");
const web = resolve("apps/web");
const next = join(web, ".next");
const verify = () => assert.equal(readFileSync(join(next, "BUILD_ID"), "utf8").trim(), build);
verify();
assert.equal(SITE_ORIGIN, "https://mochirii.com");
assert.deepEqual([SOCIAL_HOST, FORUMS_HOST], ["https://social.mochirii.com", "https://forums.mochirii.com"]);
const routes = { social: SOCIAL_HOST, forums: FORUMS_HOST };
const media = ["/assets/bg/wuxia-bg.webp", "/assets/img/brand/emblem.webp", "/assets/img/mochi-pets/gate-arrival.webp"];
const fonts = ["zhi-mang-xing-latin.woff2", "noto-serif-sc-latin.woff2"];
const links = [
  ...Array.from(readFileSync(join(web, "public/sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1])
    .filter(href => href.startsWith(SITE_ORIGIN + "/")),
  ...["social", "forums", "auth", "shop", "perks"].map(p => SITE_ORIGIN + "/" + p),
  ...HEADER_GUILD_PROFILES.map(p => p.href), DISCORD_INVITE_URL, "mailto:support@mochirii.com", "#main",
];
const headers = {
  "content-security-policy": "default-src 'none'; script-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

// Preserve the app's theme. Only adapt the Next fill images and native disclosures.
const adapters = `
.bg-photo__image,.guild-arrival__scene img{position:absolute;inset:0;width:100%;height:100%}
summary{list-style:none;cursor:pointer}
summary::-webkit-details-marker{display:none}
summary:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.nav-group[open]{z-index:1}
.nav-group[open] .nav-trigger{color:var(--accent)}
.nav-group[open] .nav-trigger .shell-icon:last-child{transform:rotate(180deg)}
.nav-group:last-child .nav-menu{inset-inline:auto 0;translate:none}
.static-mobile{display:none}
@media(max-width:980px){
  .static-mobile{display:block}
  .site-header:has(.static-mobile[open]){position:relative;margin-bottom:75dvh}
  .static-mobile .mobile-nav{position:absolute;inset:100% 0 auto;padding:12px;margin:0;background:var(--ink0);max-height:75dvh;overflow:auto}
  .static-mobile .nav-group{margin:0;padding:0}
  .static-mobile .nav-menu{position:static;translate:none;max-width:none;width:auto;max-height:none}
}
`;

// Run only against the signed-out Website shell. No Next scripts or head data are exported.
function snapshot({ site, media, links, title, routes }) {
  const one = s => document.querySelector(s);
  const header = one("#site-header");
  const parts = [header, one(".bg-photo"), one("main#main.guild-arrival-page"), one(".site-footer")];
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"]'), link => link.getAttribute("href"));
  const options = [...header.querySelectorAll(".nav .guild-language option")];
  if (options.map(o => o.value).join() !== "en,zh-Hans,zh-Hant,ja,ko,vi,th,ms,de,es,fr,pt-BR,ru" || one("#arrival-title").textContent !== "Mōchirīī " + title) throw Error("Unexpected arrival");
  const lang = document.createElement("div");
  lang.className = "nav-menu";
  for (const option of options) {
    const link = document.createElement("a");
    link.href = site + "/?lang=" + option.value;
    link.lang = option.value;
    link.textContent = option.textContent;
    link.className = "nav-item";
    lang.append(link);
  }
  function disclose(source, panel, className) {
    const group = document.createElement("details");
    group.className = className;
    const trigger = document.createElement("summary");
    trigger.className = source.className;
    trigger.append(...source.childNodes);
    if (className === "static-mobile") trigger.ariaLabel = "Menu";
    if (className === "nav-group") group.name = "navigation";
    source.replaceWith(group);
    panel.hidden = false;
    group.append(trigger, panel);
    return group;
  }
  for (const group of header.querySelectorAll(".nav-group")) {
    const disclosure = disclose(group.firstElementChild, group.lastElementChild, "nav-group");
    disclosure.dataset.section = group.dataset.section;
    group.replaceWith(disclosure);
  }
  for (const label of header.querySelectorAll(".guild-language")) {
    label.className = "nav-link nav-trigger";
    label.textContent = "Language";
    disclose(label, lang.cloneNode(true), "nav-group");
  }
  const mobile = one(".mobile-nav");
  mobile.prepend(one(".mobile-sheet details"));
  disclose(one("#menu-btn"), mobile, "static-mobile");
  one("#mobile-menu").remove();
  const body = document.createElement("body");
  body.append(...parts);
  for (const anchor of body.querySelectorAll("a")) {
    const raw = anchor.getAttribute("href");
    const href = raw === "#main" ? raw : new URL(raw, site).href;
    if (!links.includes(href) && !options.some(o => href === site + "/?lang=" + o.value)) throw Error("Unexpected link");
    anchor.setAttribute("href", raw === "/social" || raw === "/forums" ? routes[raw.slice(1)] + "/" : href);
  }
  for (const img of body.querySelectorAll("img")) {
    const url = new URL(img.src);
    const asset = url.searchParams.get("url") ?? url.pathname;
    if (!media.includes(asset)) throw Error("Unexpected image");
    img.removeAttribute("srcset");
    img.src = "/" + asset.split("/").at(-1);
  }
  const tags = "header footer nav section div span a details summary img svg path main h1 p ul li".split(" ");
  const attrs = /^(?:class|id|role|aria-(hidden|label|labelledby|current)|lang|href|target|rel|referrerpolicy|src|width|height|loading|fetchpriority|alt|name|viewBox|d|fill|stroke(?:-width|-linecap|-linejoin)?|focusable|data-(nav|section|official-profile|has-mark))$/;
  for (const node of body.querySelectorAll("*")) {
    if (!tags.includes(node.localName)) throw Error("Unexpected element " + node.localName);
    for (const attr of node.getAttributeNames()) if (!attrs.test(attr)) node.removeAttribute(attr);
  }
  return { styles, content: body.outerHTML.replace(/<!--.*?-->/gs, ""), classes: document.documentElement.className };
}

function stylesheet(styles) {
  return styles.map(src => {
    assert(/^\/_next\/static\/chunks\/[\w.-]+\.css$/.test(src));
    const css = readFileSync(join(next, src.slice(7)), "utf8")
      .replaceAll(/url\(\.\.\/media\/(zhi_mang_xing_latin|noto_serif_sc_latin)\.[\w-]+\.woff2\)/g,
        (_, name) => "url(/" + name.replaceAll("_", "-") + ".woff2)");
    assert(!/@import|url\((?!\/(?:zhi-mang-xing-latin|noto-serif-sc-latin)\.woff2\))/i.test(css));
    return css;
  }).join("\n") + adapters;
}

const origin = "http://127.0.0.1";
const browser = await chromium.launch({ args: ["--no-proxy-server", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"] });
const files = new Map();
try {
  for (const [slug, host] of Object.entries(routes)) {
    const title = slug === "social" ? "Social" : "Forums";
    const page = await browser.newPage({ serviceWorkers: "block", locale: "en", timezoneId: "Asia/Singapore" });
    page.setDefaultTimeout(6000);
    await page.route("**/*", route => {
      const { origin: requested, pathname } = new URL(route.request().url());
      if (requested !== origin) return route.abort();
      if (pathname === "/" + slug) return route.fulfill({ path: join(next, "server/app", slug + ".html") });
      if (/^\/_next\/static\/(?:chunks|media)\/[\w.~+-]+\.(?:js|css|woff2)$/.test(pathname)) {
        return route.fulfill({ path: join(next, pathname.slice(7)) });
      }
      return route.abort();
    });
    await page.goto(origin + "/" + slug);
    await page.locator(".nav .guild-language option").last().waitFor({ state: "attached" });
    const { content, styles, classes } = await page.evaluate(snapshot, { site: SITE_ORIGIN, media, links, title, routes });
    await page.close();
    assert(/^[\w -]+$/.test(classes));
    const html = `<!doctype html><html lang="en" class="${classes}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${title} · Coming Soon · Mōchirīī</title><link rel="canonical" href="${host}/"><link rel="stylesheet" href="/guild.css"></head>${content}</html>`;
    assert(!/<(?:script|iframe|form)\b|\bon[a-z]+\s*=|javascript\s*:|_next|supabase|vercel\.app|data-auth/i.test(html));
    const assets = new Map([["index.html", html], ["guild.css", stylesheet(styles)]]);
    for (const src of media) assets.set(basename(src), readFileSync(join(web, "public", src)));
    for (const name of [...fonts, "OFL-Noto-Serif-SC.txt", "OFL-Zhi-Mang-Xing.txt"]) assets.set(name, readFileSync(join(web, "app/fonts", name)));
    files.set(new URL(host).hostname, assets);
  }
} finally {
  await browser.close();
}

verify();
mkdirSync(out);
writeFileSync(join(out, "headers.json"), JSON.stringify(headers, null, 2) + "\n", { flag: "wx" });
for (const [host, assets] of files) {
  mkdirSync(join(out, host));
  for (const [name, bytes] of assets) writeFileSync(join(out, host, name), bytes, { flag: "wx" });
  console.log(host, assets.size, "local files staged for review", build);
}
