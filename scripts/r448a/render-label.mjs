// Renders scripts/r448a/label.html to the 2048×1232 label texture, flipped
// vertically like the R-1234yf label it replaces (the glTF UVs expect it).
// Usage: node scripts/r448a/render-label.mjs <out.png>   (PLAYWRIGHT_CHROMIUM_PATH optional)
import { chromium } from "playwright";
import sharp from "sharp";
import path from "node:path";
const out = process.argv[2];
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 2048, height: 1232 }, deviceScaleFactor: 1 });
await page.goto("file://" + path.resolve("scripts/r448a/label.html"));
await page.evaluate(() => document.fonts.ready);
const png = await page.screenshot({ clip: { x: 0, y: 0, width: 2048, height: 1232 } });
await browser.close();
await sharp(png).flip().png({ compressionLevel: 9 }).toFile(out);
await sharp(png).png().toFile(out.replace(/\.png$/, ".upright.png"));
console.log("label →", out);
