import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { bundleById, reviewById } from "./jade-expansion.ts";

// Only canonical catalogue entries select notices. No request-supplied path.
export async function rewardFontNotice(id: string) {
  const reward = reviewById.get(id);
  const font = reward?.slot === "font" ? reward : bundleById.get(id)?.members.find(item => item.slot === "font");
  if (!font) return undefined;
  const assets = join(process.cwd(), "review-assets");
  const fonts = join(assets, "jade-expansion/fonts");
  if (font.id === "font-sourceserif4") return readFile(join(fonts, "SourceSerif4-LICENSE.md"), "utf8");
  if (font.sample) return readFile(join(assets, "language", font.id.slice(5) + "-OFL.txt"), "utf8");
  // Each family has its own attribution. The full common OFL 1.1 is
  // preserved in the notice after the Pacifico attribution.
  const notices = await readFile(join(fonts, "NOTICE.txt"), "utf8");
  const entry = notices.split("===== " + font.name + " =====")[1]?.split("=====")[0];
  const attribution = entry?.split(/^---+/m)[0].trim();
  const license = notices.match(/^SIL OPEN FONT LICENSE Version 1\.1[\s\S]*?OTHER DEALINGS IN THE FONT SOFTWARE\./m)?.[0];
  if (!attribution || !license) throw new Error("Missing catalogue font notice");
  return attribution + "\n\n" + license;
}
