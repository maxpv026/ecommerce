// Renders a label template (scripts/models/label-*.html?…) at its true aspect
// in headless Chromium and resamples it to the texture size, flipped
// vertically like the source label (the glTF UVs expect it).
import { chromium } from "playwright";
import sharp from "sharp";
import path from "node:path";

let browser = null;
export async function renderLabel({ template, params }, logicalWidth, [texW, texH], { flip = true } = {}) {
  browser ??= await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: logicalWidth, height: texH }, deviceScaleFactor: 1 });
  await page.goto(`file://${path.resolve(template)}?${new URLSearchParams(params)}`);
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: logicalWidth, height: texH } });
  await page.close();
  let img = sharp(shot).resize(texW, texH, { fit: "fill", kernel: "lanczos3" });
  if (flip) img = img.flip();
  return img.png({ compressionLevel: 9 }).toBuffer();
}
export async function closeLabels() {
  await browser?.close();
  browser = null;
}
