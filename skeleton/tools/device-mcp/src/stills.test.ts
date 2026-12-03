import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseRawScreencap, pickStills, stillTileArgs, STILL_WIDTH_PX } from './stills.ts';

function raw(width: number, height: number, format: number, header: 12 | 16, bpp = 4): Uint8Array {
  const buf = new Uint8Array(header + width * height * bpp);
  const view = new DataView(buf.buffer);
  view.setUint32(0, width, true);
  view.setUint32(4, height, true);
  view.setUint32(8, format, true);
  if (header === 16) view.setUint32(12, 1, true);
  return buf;
}

describe('raw screencap', () => {
  it('reads both header sizes and the pixel format', () => {
    expect(parseRawScreencap(raw(4, 3, 1, 16))).toEqual({
      width: 4,
      height: 3,
      pix: 'rgba',
      headerBytes: 16,
    });
    expect(parseRawScreencap(raw(4, 3, 1, 12))?.headerBytes).toBe(12);
    expect(parseRawScreencap(raw(4, 3, 4, 16, 2))?.pix).toBe('rgb565le');
  });

  it('refuses dumps that do not add up', () => {
    expect(parseRawScreencap(new Uint8Array(8))).toBeUndefined();
    expect(parseRawScreencap(raw(4, 3, 99, 16))).toBeUndefined();
    expect(parseRawScreencap(raw(4, 3, 1, 16).slice(0, 40))).toBeUndefined();
  });

  it('a kept still is 540 px wide; a tile carries its time', () => {
    const frame = { width: 1080, height: 2400, pix: 'rgba', headerBytes: 16 };
    const kept = stillTileArgs({ raw: 'a.raw', frame, output: 'a.jpg' });
    expect(kept).toContain(`scale=${STILL_WIDTH_PX}:-2`);
    expect(kept).toContain('-skip_initial_bytes');
    const tile = stillTileArgs({ raw: 'a.raw', frame, output: 't.jpg', cols: 6, label: '12.0 s' });
    expect(tile.join(' ')).toContain("text='12.0 s'");
  });
});

describe('pickStills', () => {
  it('keeps every still when they fit, else spreads them with the first and last', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 1, max: 48 }), (n, slots) => {
        const picked = pickStills(n, slots);
        expect(picked.length).toBeLessThanOrEqual(Math.max(slots, 0));
        expect(new Set(picked).size).toBe(picked.length);
        expect(picked).toEqual([...picked].sort((a, b) => a - b));
        for (const i of picked) {
          expect(i).toBeGreaterThanOrEqual(0);
          expect(i).toBeLessThan(n);
        }
        if (n <= slots) expect(picked).toHaveLength(n);
        else {
          expect(picked[0]).toBe(0);
          if (slots > 1) expect(picked.at(-1)).toBe(n - 1);
        }
      }),
    );
  });
});
