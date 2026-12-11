import { readFileSync } from "node:fs";
import { readAppCss } from "./lib/app-css.mjs";

const cssPath = "apps/web/app/styles/*.css";
const css = readAppCss().replace(/\r\n/g, "\n");
const homePagePath = "apps/web/app/page.tsx";
const homePage = readFileSync(homePagePath, "utf8").replace(/\r\n/g, "\n");
const sharedHero = readFileSync("apps/web/components/public-pages/common.tsx", "utf8");

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function assertIncludes(label, snippet) {
  if (!css.includes(snippet)) fail(`${label} is missing from ${cssPath}.`);
}

assertIncludes("Shared hero shell padding token", "--hero-shell-pad-top:");
assertIncludes("Shared hero image aspect token", "--hero-image-aspect:3 / 2;");
assertIncludes("Shared hero frame width token", "--hero-frame-max-width:var(--container);");
assertIncludes("Shared hero image gap token", "--hero-image-to-card-gap:");
assertIncludes("Shared hero shell padding", ".page-hero-shell{position:relative; z-index:10; padding-top:var(--hero-shell-pad-top);}");
assertIncludes("Shared hero frame width", ".page-hero-shell > .container{max-width:var(--hero-frame-max-width);}");
assertIncludes("Shared hero aspect ratio", "aspect-ratio:var(--hero-image-aspect);");
assertIncludes("Shared hero radius", "border-radius:var(--hero-image-radius);");
assertIncludes("Shared hero image fit", "object-fit:contain;");
assertIncludes("Shared hero image position", "object-position:center;");
assertIncludes("Shared responsive hero layout", ".page-hero-layout{");
assertIncludes("Shared hero image/copy gap", "gap:var(--hero-image-to-card-gap);");
assertIncludes("Shared narrow hero layout", ".page-hero-layout{grid-template-columns:minmax(0,1fr);}");
if (!/\.home-masthead\s*\{/.test(css)) fail("Home hero layout is missing.");
if (!/\.home-landscape\s*\{/.test(css)) fail("Home landscape crop is missing.");
assertIncludes("Surface hero shell token", "--surface-hero-shell:var(--bg-1);");
assertIncludes("Surface primary card token", "--surface-primary-card:var(--bg-0);");
assertIncludes("Surface quiet card token", "--surface-quiet-card:var(--bg-2);");
assertIncludes("Tool panel surface token", "--surface-tool-panel:rgba(7,10,13,.74);");
assertIncludes("Admin panel surface token", "--surface-admin-panel:rgba(7,10,13,.86);");

const bannedHeroGeometry = new Set([
  "aspect-ratio",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "border-radius",
  "overflow",
  "isolation",
  "object-fit",
  "object-position",
  "transform",
  "transform-origin",
  "filter",
]);

const bannedHeroImageGeometry = new Set([
  "aspect-ratio",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "object-fit",
  "object-position",
  "transform",
  "transform-origin",
  "filter",
  "background",
]);

const bannedHeroShellSpacing = new Set([
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
]);

const bannedPageHeroTokens = new Set([
  "--hero-frame-max-width",
  "--hero-image-to-card-gap",
]);

function declarations(body) {
  return body
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(":");
      if (colon === -1) return null;
      return {
        prop: line.slice(0, colon).trim().toLowerCase(),
        value: line.slice(colon + 1).trim().toLowerCase(),
      };
    })
    .filter(Boolean);
}

for (const match of css.matchAll(/--hero-image-to-card-gap\s*:\s*([^;]+);/g)) {
  const value = match[1].trim();
  if (/(?:^|[,(]\s*)-\d/u.test(value)) {
    fail(`Negative hero image/card spacing is not allowed: --hero-image-to-card-gap:${value};`);
  }
}

function assertInOrder(label, source, markers) {
  let previous = -1;
  for (const marker of markers) {
    const index = source.indexOf(marker, previous + 1);
    if (index === -1) {
      fail(`${label}: missing or out-of-order ${marker}.`);
      return;
    }
    previous = index;
  }
}

assertInOrder("Shared hero title and art", sharedHero, [
  'className="container page-hero-layout"',
  "page-hero-intro",
  "<h1",
  'className="page-hero"',
  'className="page-hero__img"',
]);
assertInOrder(homePagePath, homePage, [
  'className="home-masthead"',
  'id="homeHeading"',
  'id="heroDescriptor"',
  "Joining Guide",
  'className="home-landscape"',
  'id="homeUpdatesHeading"',
  'id="homeGuideHeading"',
  'id="homeSpotlightHeading"',
  'id="homeGalleryHeading"',
  'className="home-section home-guild-seal"',
]);

for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selector = match[1].trim();
  if (!selector.includes("body[data-page=")) continue;

  const props = declarations(match[2]);

  for (const { prop } of props) {
    if (bannedPageHeroTokens.has(prop)) {
      fail(`Page-scoped hero sizing/spacing token is not allowed: ${selector} sets ${prop}.`);
    }
  }

  if (selector.includes(".hero-overlap")) {
    fail(`Page-scoped hero-overlap spacing is not allowed: ${selector}`);
    continue;
  }

  if (selector.includes(".page-hero-shell")) {
    for (const { prop } of props) {
      if (bannedHeroShellSpacing.has(prop)) {
        fail(`Page-scoped hero shell spacing is not allowed: ${selector} sets ${prop}.`);
      }
    }
  }

  if (selector.includes(".page-hero__img")) {
    for (const { prop, value } of props) {
      if (prop === "transform" && value === "none") continue;
      if (bannedHeroImageGeometry.has(prop)) {
        fail(`Page-scoped hero image geometry is not allowed: ${selector} sets ${prop}.`);
      }
    }
  }

  if (selector.includes(".page-hero") && !selector.includes(".page-hero__img") && !selector.includes(".page-hero-shell")) {
    for (const { prop, value } of props) {
      if (prop === "transform" && value === "none") continue;
      if (bannedHeroGeometry.has(prop)) {
        fail(`Page-scoped hero geometry is not allowed: ${selector} sets ${prop}.`);
      }
    }
  }
}

if (process.exitCode) process.exit(process.exitCode);

console.log("Universal hero spacing validation OK.");
