/**
 * Recovers a screen recording whose end was lost (FN-023: the computer's disk filled
 * during `adb pull`, so the MP4 index at the end of the file never arrived).
 *
 * Android's MediaMuxer writes `ftyp`, a reserved `free` box, then one `mdat` with the
 * H.264 frames as length-prefixed NAL units; the index (`moov`), which also holds the
 * codec header (SPS and PPS), comes last. This script walks the `mdat`, converts the
 * NAL units to an Annex B stream and puts the SPS and PPS of a reference recording in
 * front: one made on the same phone with the same settings (`screenrecord` with the
 * same bit rate and size). Frame times are lost; ffmpeg then gives the frames a fixed
 * rate, so times in the result are approximate.
 *
 *   node --experimental-strip-types src/recover.ts <broken.mp4> <reference.h264> <out.h264>
 *
 * The reference is made with:
 *   ffmpeg -i ref.mp4 -c:v copy -bsf:v h264_mp4toannexb -f h264 ref.h264
 */
import { closeSync, openSync, readSync, statSync, writeFileSync } from 'node:fs';

const START = Buffer.from([0, 0, 0, 1]);

/** SPS (7) and PPS (8) units at the start of an Annex B stream. */
export function parameterSets(annexB: Buffer): Buffer[] {
  const units: Buffer[] = [];
  // Start codes are 00 00 01 or 00 00 00 01 (ffmpeg writes both). Returns where the
  // code begins and where the unit after it begins.
  const next = (from: number): { at: number; unit: number } | undefined => {
    for (let j = from; j + 2 < annexB.length; j += 1) {
      if (annexB[j] !== 0 || annexB[j + 1] !== 0) continue;
      if (annexB[j + 2] === 1) return { at: j, unit: j + 3 };
      if (annexB[j + 2] === 0 && annexB[j + 3] === 1) return { at: j, unit: j + 4 };
    }
    return undefined;
  };
  let code = next(0);
  while (code && units.length < 8) {
    const following = next(code.unit);
    const unit = annexB.subarray(code.unit, following ? following.at : annexB.length);
    const type = (unit[0] ?? 0) & 0x1f;
    if (type === 7 || type === 8) units.push(Buffer.from(unit));
    // Only the parameter sets: never a picture of the reference.
    if (type === 5 || type === 1) break;
    code = following;
  }
  return units;
}

/** Offset and size of the first `mdat` payload. */
export function findMdat(fd: number, fileSize: number): { start: number; end: number } {
  let pos = 0;
  const head = Buffer.alloc(16);
  while (pos + 8 <= fileSize) {
    readSync(fd, head, 0, 16, pos);
    let size = head.readUInt32BE(0);
    const type = head.toString('latin1', 4, 8);
    let headerSize = 8;
    if (size === 1) {
      size = Number(head.readBigUInt64BE(8));
      headerSize = 16;
    } else if (size === 0) {
      size = fileSize - pos;
    }
    if (type === 'mdat') return { start: pos + headerSize, end: Math.min(fileSize, pos + size) };
    if (size < 8) break;
    pos += size;
  }
  throw new Error('no mdat box');
}

function main(): void {
  const [broken, reference, out] = process.argv.slice(2);
  if (!broken || !reference || !out) {
    console.error('usage: recover.ts <broken.mp4> <reference.h264> <out.h264>');
    process.exit(2);
  }
  const sets = parameterSets(
    Buffer.from(
      // Small file: the reference is a few seconds long.
      (() => {
        const fd = openSync(reference, 'r');
        const b = Buffer.alloc(Math.min(statSync(reference).size, 1 << 20));
        readSync(fd, b, 0, b.length, 0);
        closeSync(fd);
        return b;
      })(),
    ),
  );
  if (sets.length < 2) throw new Error('reference has no SPS and PPS');
  const size = statSync(broken).size;
  const fd = openSync(broken, 'r');
  const { start, end } = findMdat(fd, size);
  const parts: Buffer[] = sets.flatMap((s) => [START, s]);
  const len = Buffer.alloc(4);
  let pos = start;
  let units = 0;
  let pictures = 0;
  while (pos + 4 <= end) {
    readSync(fd, len, 0, 4, pos);
    const n = len.readUInt32BE(0);
    if (n === 0 || pos + 4 + n > end) break; // the cut: a unit that did not arrive whole
    const unit = Buffer.alloc(n);
    readSync(fd, unit, 0, n, pos + 4);
    const forbidden = (unit[0] ?? 0x80) & 0x80;
    if (forbidden) break;
    const type = (unit[0] ?? 0) & 0x1f;
    if (type === 1 || type === 5) pictures += 1;
    parts.push(START, unit);
    units += 1;
    pos += 4 + n;
  }
  closeSync(fd);
  writeFileSync(out, Buffer.concat(parts));
  console.log(
    `recovered ${pictures} pictures in ${units} units; ${((pos - start) / 1e6).toFixed(1)} of ${((end - start) / 1e6).toFixed(1)} MB of frames read`,
  );
}

main();
