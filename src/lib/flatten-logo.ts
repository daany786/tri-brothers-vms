import { PNG } from "pngjs";

/** Composite transparent pixels onto white so PDFKit cannot paint a black box. */
export function flattenLogoForPdf(buffer: Buffer): Buffer {
  try {
    const png = PNG.sync.read(buffer);
    const { data } = png;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a >= 255) continue;
      const t = a / 255;
      data[i] = Math.round(data[i] * t + 255 * (1 - t));
      data[i + 1] = Math.round(data[i + 1] * t + 255 * (1 - t));
      data[i + 2] = Math.round(data[i + 2] * t + 255 * (1 - t));
      data[i + 3] = 255;
    }
    return PNG.sync.write(png);
  } catch {
    return buffer;
  }
}
