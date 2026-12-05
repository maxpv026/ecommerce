/**
 * Shrinks a phone photo in the browser before it is uploaded, so text on a
 * certificate stays sharp while the request stays far under Vercel's 4.5 MB
 * body limit (and a 12-megapixel photo doesn't crawl over mobile data).
 *
 *   PDFs           untouched (the server allows 4 MB)
 *   small images   JPEG / PNG / WebP up to 1.5 MB: untouched
 *   everything     else (large photos, HEIC from an iPhone library): drawn
 *                  onto a canvas, longest side ≤ 2000 px, JPEG ~0.82,
 *                  stepping quality / size down until it is ≤ 2 MB
 *
 * Orientation comes from EXIF (createImageBitmap "from-image"), so a portrait
 * photo of a certificate isn't uploaded sideways.
 */
export const COMPRESS_TARGET_BYTES = 2 * 1024 * 1024;
const KEEP_AS_IS_BYTES = 1.5 * 1024 * 1024;
const KEEP_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Resolves to the file to upload; rejects when the image can't be decoded at all. */
export async function compressImageForUpload(file: File, opts: { maxDim?: number; quality?: number; targetBytes?: number } = {}): Promise<File> {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  if (KEEP_TYPES.includes(file.type) && file.size <= KEEP_AS_IS_BYTES) return file;
  const maxDim = opts.maxDim ?? 2000;
  const target = opts.targetBytes ?? COMPRESS_TARGET_BYTES;
  const source = await decode(file);
  const w0 = "naturalWidth" in source ? source.naturalWidth : source.width;
  const h0 = "naturalHeight" in source ? source.naturalHeight : source.height;
  let scale = Math.min(1, maxDim / Math.max(w0, h0));
  let quality = opts.quality ?? 0.82;
  for (let attempt = 0; attempt < 8; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#fff"; // a transparent PNG becomes white paper, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await toBlob(canvas, quality);
    if (blob && (blob.size <= target || attempt === 7)) {
      if ("close" in source) source.close();
      const name = file.name.replace(/\.[^.]+$/, "") || "certificate";
      return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    }
    // Quality first (text stays crisp longer than at a smaller size), then size.
    if (quality > 0.62) quality -= 0.1;
    else scale *= 0.82;
  }
  if ("close" in source) source.close();
  throw new Error("compress-failed");
}
