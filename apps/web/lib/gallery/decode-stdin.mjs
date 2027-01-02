// Single-use decoder in a read-only, network-free Linux sandbox. The trusted
// launcher also applies an independent wall-clock watchdog outside this process.
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { GALLERY_INPUT_MAX_BYTES, GALLERY_PROCESSING_MAX_RSS } from "./media-policy.ts";
import { processGalleryImage } from "./process-image.ts";

const limit = (name) => readFileSync("/sys/fs/cgroup/" + name, "utf8").trim();
try {
  const memory = Number(limit("memory.max"));
  if (!Number.isSafeInteger(memory) || memory <= 0 || memory > GALLERY_PROCESSING_MAX_RSS
      || limit("memory.swap.max") !== "0" || process.getuid() === 0
      || Object.keys(networkInterfaces()).some((name) => name !== "lo")) {
    throw new Error("Isolation required.");
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > GALLERY_INPUT_MAX_BYTES) throw new Error("Oversize.");
    chunks.push(chunk);
  }
  const result = await processGalleryImage(Buffer.concat(chunks, length));
  process.stdout.write(JSON.stringify(result));
} catch {
  // Never return stack traces, input, decoder diagnostics, or partial output.
  process.exitCode = 1;
}
