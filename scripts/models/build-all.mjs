// Builds the R-134a "My Energy" family into <outDir> (default public/) and,
// from the 12 kg, the gas-level r134a.glb (home hero, fallback).
// Usage: node scripts/models/build-all.mjs [outDir]    (PLAYWRIGHT_CHROMIUM_PATH optional)
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { VARIANTS } from "./variants.mjs";
import { buildCylinder } from "./build-cylinder.mjs";
import { buildDrum } from "./build-drum.mjs";
import { closeLabels } from "./label.mjs";

const outDir = process.argv[2] ?? "public";
mkdirSync(outDir, { recursive: true });
for (const v of VARIANTS) {
  const out = path.join(outDir, `${v.file}.glb`);
  const info = v.kind === "drum" ? await buildDrum(v, out) : await buildCylinder(v, out);
  console.log(`${v.file.padEnd(10)} ${(statSync(out).size / 1024).toFixed(0).padStart(4)} KB  bbox ${info.size.join(" × ")} m  ${JSON.stringify({ ...info, size: undefined })}`);
}
copyFileSync(path.join(outDir, "r134a-12.glb"), path.join(outDir, "r134a.glb"));
console.log("r134a.glb  = r134a-12.glb");
await closeLabels();
