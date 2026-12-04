/**
 * Image files in Node for the Studio (T13): PNG (pngjs) and JPEG (jpeg-js) to RGBA pixels,
 * with a phone photo's orientation tag applied, and RGBA to PNG for textures.
 */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import type { RgbaImage } from '@hauntkit/drawing/core';

/** The EXIF orientation of a JPEG (1 to 8), 1 when absent. */
export function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== 0xffd8) return 1;
  let at = 2;
  while (at + 4 < bytes.length) {
    const marker = view.getUint16(at);
    const size = view.getUint16(at + 2);
    if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966) {
      const tiff = at + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      const entries = view.getUint16(ifd, little);
      for (let i = 0; i < entries; i += 1) {
        const e = ifd + 2 + i * 12;
        if (view.getUint16(e, little) === 0x0112) return view.getUint16(e + 8, little);
      }
      return 1;
    }
    if ((marker & 0xff00) !== 0xff00) return 1;
    at += 2 + size;
  }
  return 1;
}

/** Applies an EXIF orientation, so the image looks as the person saw it. */
export function orient(img: RgbaImage, orientation: number): RgbaImage {
  if (orientation <= 1 || orientation > 8) return img;
  const swap = orientation >= 5;
  const w = swap ? img.height : img.width;
  const h = swap ? img.width : img.height;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < img.height; y += 1)
    for (let x = 0; x < img.width; x += 1) {
      // Where source pixel (x, y) goes, per the EXIF definition of each orientation.
      const [tx, ty] = (() => {
        switch (orientation) {
          case 2:
            return [img.width - 1 - x, y];
          case 3:
            return [img.width - 1 - x, img.height - 1 - y];
          case 4:
            return [x, img.height - 1 - y];
          case 5:
            return [y, x];
          case 6:
            return [img.height - 1 - y, x];
          case 7:
            return [img.height - 1 - y, img.width - 1 - x];
          default:
            return [y, img.width - 1 - x];
        }
      })();
      out.set(
        img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
        (ty * w + tx) * 4,
      );
    }
  return { width: w, height: h, data: out };
}

export function readImage(path: string): RgbaImage {
  const bytes = readFileSync(path);
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const png = PNG.sync.read(bytes);
    return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const raw = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      maxMemoryUsageInMB: 512,
    });
    const img = { width: raw.width, height: raw.height, data: new Uint8ClampedArray(raw.data) };
    return orient(img, jpegOrientation(bytes));
  }
  throw new Error(`${path}: only PNG and JPEG photos are read`);
}

export function encodePng(img: RgbaImage): Uint8Array {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return new Uint8Array(PNG.sync.write(png));
}
