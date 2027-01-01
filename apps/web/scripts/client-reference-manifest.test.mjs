import assert from "node:assert/strict";
import test from "node:test";
import { parseClientReferences } from "./client-reference-manifest.mjs";

const compact = `(() => {
const p0 = "static/chunks/";
const s = [p0+"a.js",p0+"b.js",p0+"c.css"];
const l = [r(0,2),[{"path":s[2],"inlined":false}]];
const m = {"entryJSFiles":{"page":l[0]},"entryCSSFiles":{"page":l[1]},"clientModules":{"a":e(7,l[0])}};
(globalThis.__RSC_MANIFEST ??= {})["/page"] = m;
})();`;

test("shared chunk entries retain the same paths and public client module identities", () => {
  const chunks = ["static/chunks/a.js", "static/chunks/b.js"];
  const expected = {
    entryJSFiles: { page: chunks },
    entryCSSFiles: { page: [{ path: "static/chunks/c.css", inlined: false }] },
    clientModules: { a: { id: 7, name: "*", chunks, async: false } },
  };
  assert.deepEqual(parseClientReferences(compact, "/page"), expected);
  assert.deepEqual(parseClientReferences('globalThis.__RSC_MANIFEST["/page"] = ' + JSON.stringify(expected) + ";", "/page"), expected);
});

test("unexpected routes, executable values and out-of-range tables are rejected", () => {
  assert.throws(() => parseClientReferences(compact, "/other"));
  assert.throws(() => parseClientReferences(compact.replace("s[2]", "s[9]"), "/page"));
  assert.throws(() => parseClientReferences(compact.replace("r(0,2)", "process.exit(1)"), "/page"));
});
