import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import schemaFile from '../asset.schema.json';
import {
  ASSET_RULES,
  assetJsonSchema,
  checkAnimations,
  checkAsset,
  checkBudget,
  checkLicense,
  checkPivot,
  checkScale,
  creditLine,
  creditOf,
  fovFromProjection,
  fromHalf,
  levelDistances,
  parseAsset,
  screenShare,
  toHalf,
  vatBytes,
  vatFrame,
  vatLayout,
  vatTexel,
  type AssetManifest,
  type GlbSummary,
} from './contract.ts';

const base = (over: Partial<AssetManifest> = {}): AssetManifest => ({
  version: 1,
  id: 'ghost',
  title: 'Ghost',
  sizeM: { width: 0.2, height: 0.3, depth: 0.18 },
  axes: { units: 'm', up: '+Y', forward: '+Z', pivot: 'base-centre' },
  levels: [
    { file: 'ghost-0.glb', triangles: 20000, screen: 0.25 },
    { file: 'ghost-1.glb', triangles: 5000, screen: 0.08 },
    { file: 'ghost-2.glb', triangles: 1200, screen: 0 },
  ],
  provenance: { origin: 'code', license: 'CC0-1.0', author: 'HauntKit contributors' },
  ...over,
});

/** A summary that fits the manifest exactly: real size, base at y = 0, centred. */
const fitting = (a: AssetManifest, i = 0, over: Partial<GlbSummary> = {}): GlbSummary => {
  const { width: w, height: h, depth: d } = a.sizeM;
  const level = a.levels[i];
  return {
    file: level?.file ?? 'x.glb',
    bytes: 100_000,
    min: [-w / 2, 0, -d / 2],
    max: [w / 2, h, d / 2],
    triangles: level?.triangles ?? 1,
    materials: 1,
    maxTexturePx: 0,
    extensions: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    ...over,
  };
};

/** Valid manifests: 1 to 4 levels, decreasing triangles and screen shares, the last at 0. */
const manifests = fc
  .record({
    w: fc.double({ min: 0.01, max: 20, noNaN: true }),
    h: fc.double({ min: 0.01, max: 20, noNaN: true }),
    d: fc.double({ min: 0.01, max: 20, noNaN: true }),
    tris: fc.uniqueArray(fc.integer({ min: 1, max: 200_000 }), { minLength: 1, maxLength: 4 }),
    shares: fc.uniqueArray(fc.double({ min: 0.001, max: 1, noNaN: true }), {
      minLength: 3,
      maxLength: 3,
    }),
  })
  .map(({ w, h, d, tris, shares }) => {
    const t = [...tris].sort((a, b) => b - a);
    const s = [...shares].sort((a, b) => b - a).slice(0, t.length - 1);
    return base({
      sizeM: { width: w, height: h, depth: d },
      levels: t.map((triangles, i) => ({ file: `m-${i}.glb`, triangles, screen: s[i] ?? 0 })),
    });
  });

describe('the asset.json contract', () => {
  it('AS1: valid manifests parse; broken ones are refused with a path', () => {
    fc.assert(
      fc.property(manifests, (a) => {
        expect(parseAsset(a).ok).toBe(true);
        // Levels out of order.
        if (a.levels.length >= 2) {
          const swapped = { ...a, levels: [...a.levels].reverse() };
          const r = parseAsset(swapped);
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.issues.join('\n')).toMatch(/^levels\.\d\.(triangles|screen)/m);
        }
        // The last level must show from 0.
        const levels = a.levels.map((l, i) =>
          i === a.levels.length - 1 ? { ...l, screen: 0.0001 } : l,
        );
        if (a.levels.length === 1 || (a.levels[a.levels.length - 2]?.screen ?? 1) > 0.0001)
          expect(parseAsset({ ...a, levels }).ok).toBe(false);
      }),
    );
    const { provenance, ...noProvenance } = base();
    expect(provenance).toBeDefined();
    expect(parseAsset(noProvenance).ok).toBe(false);
    expect(parseAsset({ ...base(), axes: { ...base().axes, up: '+Z' } }).ok).toBe(false);
    expect(parseAsset({ ...base(), extra: 1 }).ok).toBe(false);
    expect(
      parseAsset({ ...base(), levels: [{ file: '../x.glb', triangles: 1, screen: 0 }] }).ok,
    ).toBe(false);
  });

  it('the JSON Schema file is the schema (run "npm run hk -- assets schema" when it changes)', () => {
    expect(schemaFile).toEqual(assetJsonSchema());
  });
});

describe('levels of detail by screen share', () => {
  it('AS2: distances grow as shares shrink, and each threshold gives its share back', () => {
    fc.assert(
      fc.property(manifests, fc.double({ min: 20, max: 120, noNaN: true }), (a, fov) => {
        const screens = a.levels.map((l) => l.screen);
        const d = levelDistances(a.sizeM.height, fov, screens);
        expect(d[0]).toBe(0);
        for (let i = 1; i < d.length; i += 1) {
          expect(d[i] ?? 0).toBeGreaterThan(d[i - 1] ?? 0);
          // At level i's starting distance the object fills exactly level i − 1's share.
          const share = screenShare(a.sizeM.height, d[i] ?? 0, fov);
          expect(share).toBeCloseTo(screens[i - 1] ?? 0, 9);
        }
      }),
    );
    // A 30 cm ghost at 60°: level 1 from 1.04 m (25 %), level 2 from 3.25 m (8 %).
    const d = levelDistances(0.3, 60, [0.25, 0.08, 0]);
    expect(d[1]).toBeCloseTo(1.039, 3);
    expect(d[2]).toBeCloseTo(3.248, 3);
  });

  it('reads the field of view from a projection matrix', () => {
    const f = 1 / Math.tan((50 * Math.PI) / 360);
    expect(fovFromProjection([1, 0, 0, 0, 0, f])).toBeCloseTo(50, 9);
    expect(fovFromProjection([1, 0, 0, 0, 0, 0])).toBeUndefined();
  });
});

describe('asset checks', () => {
  it('AS3: scale is flagged on exactly the axes off by more than 3 % (at least 5 mm)', () => {
    fc.assert(
      fc.property(
        manifests,
        fc.tuple(
          fc.double({ min: 0.5, max: 1.5, noNaN: true }),
          fc.double({ min: 0.5, max: 1.5, noNaN: true }),
          fc.double({ min: 0.5, max: 1.5, noNaN: true }),
        ),
        (a, [fx, fy, fz]) => {
          const { width: w, height: h, depth: d } = a.sizeM;
          const s = fitting(a, 0, {
            min: [(-w * fx) / 2, 0, (-d * fz) / 2],
            max: [(w * fx) / 2, h * fy, (d * fz) / 2],
          });
          const problems = checkScale(a, s);
          const off = [
            [w * fx, w],
            [h * fy, h],
            [d * fz, d],
          ].map(
            ([x = 0, want = 0]) =>
              Math.abs(x - want) > Math.max(ASSET_RULES.sizeMinM, ASSET_RULES.sizeTolerance * want),
          );
          if (!off.some(Boolean)) expect(problems).toEqual([]);
          else expect(problems.length).toBeGreaterThan(0);
          const scale = problems.filter((p) => p.code === 'scale');
          if (scale.length > 0) expect(scale).toHaveLength(off.filter(Boolean).length);
        },
      ),
    );
    // Exported Z-up: the height along z.
    const a = base({ sizeM: { width: 0.2, height: 0.5, depth: 0.1 } });
    const zUp = checkScale(a, fitting(a, 0, { min: [-0.1, 0, -0.25], max: [0.1, 0.1, 0.25] }));
    expect(zUp.map((p) => p.code)).toEqual(['z-up']);
    // Exported in centimetres.
    const cm = checkScale(a, fitting(a, 0, { min: [-10, 0, -5], max: [10, 50, 5] }));
    expect(cm.map((p) => p.code)).toEqual(['units']);
  });

  it('AS4: the pivot is flagged when the base or the centre is off by more than 2 % (5 mm)', () => {
    fc.assert(
      fc.property(
        manifests,
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        (a, dx, dy, dz) => {
          const s0 = fitting(a);
          const s = {
            ...s0,
            min: [s0.min[0] + dx, s0.min[1] + dy, s0.min[2] + dz] as const,
            max: [s0.max[0] + dx, s0.max[1] + dy, s0.max[2] + dz] as const,
          };
          const codes = checkPivot(a, s).map((p) => p.code);
          const lim = (size: number): number =>
            Math.max(ASSET_RULES.pivotMinM, ASSET_RULES.pivotTolerance * size);
          expect(codes.includes('pivot-base')).toBe(Math.abs(dy) > lim(a.sizeM.height));
          expect(codes.includes('pivot-centre')).toBe(
            Math.abs(dx) > lim(a.sizeM.width) || Math.abs(dz) > lim(a.sizeM.depth),
          );
        },
      ),
    );
  });

  it('AS5: licenses: unknown is an error, CC BY needs a source, NC and ND warn', () => {
    const codes = (license: string, extra: Partial<AssetManifest['provenance']> = {}) =>
      checkLicense(
        base({ provenance: { origin: 'imported', license, author: 'Someone', ...extra } }),
      ).map((p) => `${p.severity}:${p.code}`);
    expect(codes('CC0-1.0')).toEqual([]);
    expect(codes('MIT')).toEqual([]);
    expect(codes('WTFPL-ish')).toEqual(['error:license-unknown']);
    expect(codes('CC-BY-4.0')).toEqual(['error:license-attribution']);
    expect(codes('CC-BY-4.0', { sourceUrl: 'https://example.org/model' })).toEqual([]);
    expect(codes('CC-BY-4.0', { attribution: '"Model" by Someone' })).toEqual([]);
    expect(codes('CC-BY-NC-4.0', { sourceUrl: 'https://example.org/m' })).toEqual([
      'warning:license-nc',
    ]);
    // No derivatives: simplified levels are derivatives.
    expect(codes('CC-BY-ND-4.0', { sourceUrl: 'https://example.org/m' })).toEqual([
      'warning:license-nd',
      'error:license-nd-levels',
    ]);
    expect(codes('LicenseRef-school-terms')).toEqual(['error:license-attribution']);
  });

  it('AS6: budgets hold exactly at their limits, and the declared count must match', () => {
    const R = ASSET_RULES;
    const a = base();
    const level0 = a.levels[0];
    if (!level0) throw new Error('fixture');
    const codesFor = (over: Partial<GlbSummary>, triangles = over.triangles) =>
      checkBudget(
        a,
        { ...level0, triangles: triangles ?? level0.triangles },
        0,
        fitting(a, 0, over),
      ).map((p) => `${p.severity}:${p.code}`);
    expect(codesFor({ triangles: R.level0WarnTriangles })).toEqual([]);
    expect(codesFor({ triangles: R.level0WarnTriangles + 1 })).toEqual([
      'warning:triangles-level0',
    ]);
    expect(codesFor({ triangles: R.maxTriangles })).toEqual(['warning:triangles-level0']);
    expect(codesFor({ triangles: R.maxTriangles + 1 })).toEqual(['error:triangles-max']);
    expect(codesFor({ bytes: R.warnBytes })).toEqual([]);
    expect(codesFor({ bytes: R.warnBytes + 1 })).toEqual(['warning:bytes-warn']);
    expect(codesFor({ bytes: R.maxBytes + 1 })).toEqual(['error:bytes-max']);
    expect(codesFor({ materials: R.maxMaterials + 1 })).toEqual(['warning:materials']);
    expect(codesFor({ maxTexturePx: R.maxTexturePx })).toEqual([]);
    expect(codesFor({ maxTexturePx: R.maxTexturePx * 2 })).toEqual(['warning:texture-size']);
    expect(codesFor({ extensions: ['KHR_texture_basisu'] })).toEqual(['error:extension-ktx2']);
    expect(codesFor({ extensions: ['KHR_draco_mesh_compression'] })).toEqual([
      'error:extension-unsupported',
    ]);
    expect(codesFor({ triangles: 20001 }, 20000)).toEqual(['error:triangles-declared']);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300_000 }), (t) => {
        const codes = codesFor({ triangles: t });
        expect(codes.includes('error:triangles-max')).toBe(t > R.maxTriangles);
        expect(codes.includes('warning:triangles-level0')).toBe(
          t > R.level0WarnTriangles && t <= R.maxTriangles,
        );
      }),
    );
  });

  it('a fitting asset has no problems, and a missing file is named', () => {
    const a = base();
    const summaries = new Map(a.levels.map((l, i) => [l.file, fitting(a, i)]));
    expect(checkAsset(a, summaries)).toEqual([]);
    summaries.delete('ghost-1.glb');
    expect(checkAsset(a, summaries).map((p) => `${p.code}:${p.file}`)).toEqual([
      'file-missing:ghost-1.glb',
    ]);
  });
});

describe('credits', () => {
  it('AS7: the line holds the license, and the attribution or the title and the author', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.option(fc.string({ minLength: 1, maxLength: 60 }), { nil: undefined }),
        (title, author, attribution) => {
          const a = base({
            title,
            provenance: {
              origin: 'imported',
              license: 'CC-BY-4.0',
              author,
              sourceUrl: 'https://models.example.org/x',
              ...(attribution ? { attribution } : {}),
            },
          });
          const line = creditLine(creditOf(a));
          expect(line).toContain('CC-BY-4.0');
          if (attribution) expect(line).toContain(attribution);
          else {
            expect(line).toContain(title);
            expect(line).toContain(author);
            expect(line).toContain('models.example.org');
          }
        },
      ),
    );
    expect(creditLine(creditOf(base()))).toBe('Ghost · HauntKit contributors · CC0-1.0');
  });
});

describe('AS8: vertex animation textures (ADR-027)', () => {
  it('every vertex at every frame has its own texel, inside the texture', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6000 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 2048 }),
        (vertices, frames, maxWidth) => {
          const layout = vatLayout(vertices, frames, maxWidth);
          expect(layout.width).toBeLessThanOrEqual(maxWidth);
          expect(layout.width * layout.rowsPerFrame).toBeGreaterThanOrEqual(vertices);
          const seen = new Set<number>();
          const step = Math.max(1, Math.floor(vertices / 50));
          for (let f = 0; f < frames; f += 1)
            for (let v = 0; v < vertices; v += step) {
              const [x, y] = vatTexel(v, f, layout);
              expect(x).toBeGreaterThanOrEqual(0);
              expect(x).toBeLessThan(layout.width);
              expect(y).toBeLessThan(layout.height);
              const key = y * layout.width + x;
              expect(seen.has(key)).toBe(false);
              seen.add(key);
            }
          expect(vatBytes(layout)).toBe(layout.width * layout.height * 8);
        },
      ),
    );
  });

  it('the frames to blend stay in the clip; a loop wraps, a single play holds its end', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 256 }),
        fc.double({ min: 1, max: 60, noNaN: true }),
        fc.double({ min: 0, max: 1e4, noNaN: true }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        fc.boolean(),
        (frames, fps, t, phase, loop) => {
          const { f0, f1, t: w } = vatFrame(t, phase, { frames, fps, loop });
          for (const f of [f0, f1]) {
            expect(Number.isInteger(f)).toBe(true);
            expect(f).toBeGreaterThanOrEqual(0);
            expect(f).toBeLessThan(frames);
          }
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThan(1 + 1e-9);
          if (loop) expect(f1).toBe((f0 + 1) % frames);
          else expect(f1).toBe(Math.min(frames - 1, f0 + 1));
        },
      ),
    );
    expect(vatFrame(100, 0, { frames: 24, fps: 12, loop: false })).toEqual({
      f0: 23,
      f1: 23,
      t: 0,
    });
    expect(vatFrame(2, 0, { frames: 24, fps: 12, loop: true }).f0).toBe(0);
  });

  it('half floats round-trip within their precision', () => {
    fc.assert(
      fc.property(fc.double({ min: -60, max: 60, noNaN: true }), (x) => {
        const back = fromHalf(toHalf(x));
        // 11 significant bits: a relative error of at most 2^-11, or 2^-24 near zero.
        expect(Math.abs(back - x)).toBeLessThanOrEqual(Math.max(Math.abs(x) * 2 ** -11, 2 ** -24));
      }),
    );
    expect(fromHalf(toHalf(1))).toBe(1);
    expect(toHalf(1)).toBe(0x3c00);
  });
});

describe('AS9: animations in asset.json (ADR-027)', () => {
  const anim = {
    name: 'float',
    kind: 'vat' as const,
    level: 2,
    file: 'ghost-float.vat.bin',
    vertices: 931,
    frames: 24,
    fps: 12,
    loop: true,
    encoding: 'float16' as const,
    width: 931,
  };
  it('a well-formed animation parses; a wrong level, width or a too tall texture do not', () => {
    expect(parseAsset(base({ animations: [anim] })).ok).toBe(true);
    const issues = (a: unknown): string[] => {
      const r = parseAsset(base({ animations: [a as typeof anim] }));
      return r.ok ? [] : r.issues;
    };
    expect(issues({ ...anim, level: 3 }).join(' ')).toMatch(/no level 3/);
    expect(issues({ ...anim, width: 512 }).join(' ')).toMatch(/width must be 931/);
    expect(issues({ ...anim, vertices: 40_000, width: 2048, frames: 200 }).join(' ')).toMatch(
      /px tall/,
    );
    const twice = parseAsset(base({ animations: [anim, { ...anim, file: 'b.vat.bin' }] }));
    expect(twice.ok ? [] : twice.issues).toEqual([expect.stringMatching(/its own name/)]);
  });
  it('the checks compare the vertices with the level and the file size with the layout', () => {
    const a = base({ animations: [anim] });
    const summaries = new Map(a.levels.map((l, i) => [l.file, fitting(a, i, { vertices: 931 })]));
    const right = new Map([[anim.file, 931 * 24 * 8]]);
    const codes = (s: typeof summaries, f?: Map<string, number>) =>
      checkAnimations(a, s, f).map((p) => p.code);
    expect(codes(summaries, right)).toEqual([]);
    expect(codes(summaries)).toEqual([]);
    expect(codes(summaries, new Map([[anim.file, 1000]]))).toEqual(['vat-size']);
    expect(codes(summaries, new Map())).toEqual(['file-missing']);
    const other = new Map(a.levels.map((l, i) => [l.file, fitting(a, i, { vertices: 900 })]));
    expect(codes(other, right)).toEqual(['vat-vertices']);
  });
});
