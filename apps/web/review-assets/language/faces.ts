import { fallback } from "./fallback";

const thai = "U+02D7, U+0303, U+0331, U+0E01-0E5B, U+200C-200D, U+25CC";
const latin_ext = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF";
const latin = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const khmer = "U+1780-17FF, U+19E0-19FF, U+200C-200D, U+25CC";
const lao = "U+0E81-0EDF, U+200C-200D, U+25CC";
const myanmar = "U+1000-109F, U+200C-200D, U+25CC, U+A92E, U+A9E0-A9FE, U+AA60-AA7F, U+116D0-116E3";
const tamil = "U+0964-0965, U+0B82-0BFA, U+200C-200D, U+20B9, U+25CC";
const vietnamese = "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB";

const faces = [
  [fallback, new URL("./noto-sans-thai-400.woff2", import.meta.url).href, thai],
  ["font-noto-sans-thai", new URL("./noto-sans-thai-600.woff2", import.meta.url).href, thai],
  ["font-noto-sans-thai", new URL("./noto-sans-thai-600-latin-ext.woff2", import.meta.url).href, latin_ext],
  ["font-noto-sans-thai", new URL("./noto-sans-thai-600-latin.woff2", import.meta.url).href, latin],
  [fallback, new URL("./noto-sans-khmer-400.woff2", import.meta.url).href, khmer],
  ["font-noto-sans-khmer", new URL("./noto-sans-khmer-600.woff2", import.meta.url).href, khmer],
  ["font-noto-sans-khmer", new URL("./noto-sans-khmer-600-latin-ext.woff2", import.meta.url).href, latin_ext],
  ["font-noto-sans-khmer", new URL("./noto-sans-khmer-600-latin.woff2", import.meta.url).href, latin],
  [fallback, new URL("./noto-sans-lao-400.woff2", import.meta.url).href, lao],
  ["font-noto-sans-lao", new URL("./noto-sans-lao-600.woff2", import.meta.url).href, lao],
  ["font-noto-sans-lao", new URL("./noto-sans-lao-600-latin-ext.woff2", import.meta.url).href, latin_ext],
  ["font-noto-sans-lao", new URL("./noto-sans-lao-600-latin.woff2", import.meta.url).href, latin],
  [fallback, new URL("./noto-sans-myanmar-400.woff2", import.meta.url).href, myanmar],
  ["font-noto-sans-myanmar", new URL("./noto-sans-myanmar-600.woff2", import.meta.url).href, myanmar],
  ["font-noto-sans-myanmar", new URL("./noto-sans-myanmar-600-latin-ext.woff2", import.meta.url).href, latin_ext],
  ["font-noto-sans-myanmar", new URL("./noto-sans-myanmar-600-latin.woff2", import.meta.url).href, latin],
  [fallback, new URL("./noto-sans-tamil-400.woff2", import.meta.url).href, tamil],
  ["font-noto-sans-tamil", new URL("./noto-sans-tamil-600.woff2", import.meta.url).href, tamil],
  ["font-noto-sans-tamil", new URL("./noto-sans-tamil-600-latin-ext.woff2", import.meta.url).href, latin_ext],
  ["font-noto-sans-tamil", new URL("./noto-sans-tamil-600-latin.woff2", import.meta.url).href, latin],
  [fallback, new URL("./noto-sans-400.woff2", import.meta.url).href, vietnamese],
] as const;

const registered = new Set<string>();

function register(id: string) {
  if (registered.has(id)) return;
  for (const [family, url, unicodeRange] of faces) {
    if (family !== id) continue;
    document.fonts.add(new FontFace(family, "url(" + url + ") format(woff2)", {
      unicodeRange, display: "swap", weight: family === fallback ? "400" : "600",
    }));
  }
  registered.add(id);
}

export function registerScriptFonts(id?: string) {
  register(fallback);
  if (id?.startsWith("font-noto-sans-")) register(id);
}
