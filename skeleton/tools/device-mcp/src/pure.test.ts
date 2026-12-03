import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildOpenUrl,
  filterLog,
  isChromeForeground,
  localPort,
  parseBattery,
  parseFocus,
  parseThermal,
  shellQuote,
} from './adb.ts';
import { pickTab, type CdpTab } from './cdp.ts';
import {
  contactSheetArgs,
  contactSheetFilter,
  filterPath,
  MAX_SHEET_WIDTH_PX,
  sheetLayout,
  tileWidth,
} from './ffmpeg.ts';
import { sanitizeLabel, sessionDirName } from './session.ts';

/** Exact POSIX parser for a single word made of '...' segments and \' escapes. */
function unquote(word: string): string {
  let out = '';
  let i = 0;
  while (i < word.length) {
    if (word[i] === "'") {
      const end = word.indexOf("'", i + 1);
      if (end < 0) throw new Error('unterminated quote');
      out += word.slice(i + 1, end);
      i = end + 1;
    } else if (word[i] === '\\') {
      out += word[i + 1] ?? '';
      i += 2;
    } else {
      throw new Error(`unquoted character ${word[i]}`);
    }
  }
  return out;
}

describe('shellQuote (P1)', () => {
  it('round-trips any string through a POSIX shell word', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        expect(unquote(shellQuote(s))).toBe(s);
      }),
    );
  });
});

describe('buildOpenUrl (P2)', () => {
  it('quotes the URL and names the Chrome component', () => {
    const cmd = buildOpenUrl('http://localhost:5170/?lang=es&t=1');
    expect(cmd).toContain("'http://localhost:5170/?lang=es&t=1'");
    expect(cmd).toContain('-n com.android.chrome/com.google.android.apps.chrome.Main');
  });

  it('rejects every scheme other than http and https', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z0-9+.-]{0,9}$/), (scheme) => {
        fc.pre(scheme !== 'http' && scheme !== 'https');
        expect(() => buildOpenUrl(`${scheme}://example.com/x`)).toThrow();
      }),
    );
    expect(() => buildOpenUrl('javascript:alert(1)')).toThrow();
    expect(() => buildOpenUrl('not a url')).toThrow();
  });

  it('finds the local port to reverse', () => {
    expect(localPort('http://localhost:5170/')).toBe(5170);
    expect(localPort('https://pedroyp.github.io/hauntkit/')).toBeUndefined();
  });
});

describe('device parsers', () => {
  it('reads the focused window', () => {
    const chrome = parseFocus(
      '  mCurrentFocus=Window{c7007a9 u0 com.android.chrome/com.google.android.apps.chrome.Main}\n',
    );
    expect(chrome?.package).toBe('com.android.chrome');
    expect(isChromeForeground(chrome)).toBe(true);
    const shade = parseFocus('mCurrentFocus=Window{66ddc02 u0 NotificationShade}');
    expect(shade).toEqual({ window: 'NotificationShade' });
    expect(isChromeForeground(shade)).toBe(false);
    expect(parseFocus('nothing here')).toBeUndefined();
  });

  it('reads battery and thermal status', () => {
    const battery = parseBattery(
      'Current Battery Service state:\n  AC powered: false\n  USB powered: true\n  status: 2\n  level: 47\n  temperature: 312\n',
    );
    expect(battery).toEqual({
      plugged: true,
      levelPercent: 47,
      temperatureC: 31.2,
      status: 'charging',
    });
    const thermal = parseThermal(
      'Thermal Status: 1\nCached temperatures:\n\tTemperature{mValue=30.0, mType=3, mName=skin, mStatus=0}\n' +
        'Current temperatures from HAL:\n\tTemperature{mValue=41.5, mType=3, mName=skin, mStatus=1}\n\tTemperature{mValue=33.1, mType=2, mName=battery, mStatus=0}\n',
    );
    expect(thermal.status).toBe(1);
    expect(thermal.temperatures).toEqual([
      { name: 'skin', type: 3, valueC: 41.5 },
      { name: 'battery', type: 2, valueC: 33.1 },
    ]);
  });

  it('filters log lines, newest last', () => {
    expect(filterLog('a chromium 1\nb other\nc chromium 2\nd chromium 3\n', /chromium/, 2)).toEqual(
      ['c chromium 2', 'd chromium 3'],
    );
  });
});

describe('sheetLayout (P3)', () => {
  it('covers the range evenly with at most cols × rows tiles', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 400, noNaN: true }),
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 6 }),
        fc.option(fc.double({ min: 0, max: 400, noNaN: true }), { nil: undefined }),
        fc.option(fc.double({ min: 0, max: 400, noNaN: true }), { nil: undefined }),
        (durationS, cols, rows, startS, endS) => {
          const l = sheetLayout({
            durationS,
            cols,
            rows,
            ...(startS !== undefined ? { startS } : {}),
            ...(endS !== undefined ? { endS } : {}),
          });
          expect(l.count).toBeGreaterThanOrEqual(1);
          expect(l.count).toBeLessThanOrEqual(cols * rows);
          expect(l.times).toHaveLength(l.count);
          expect(l.times[0]).toBeCloseTo(l.startS, 9);
          expect(l.startS).toBeGreaterThanOrEqual(0);
          expect((l.times.at(-1) ?? 0) - 1e-9).toBeLessThanOrEqual(
            Math.max(l.startS, l.startS + l.lengthS),
          );
          for (let i = 1; i < l.times.length; i += 1)
            expect((l.times[i] ?? 0) - (l.times[i - 1] ?? 0)).toBeCloseTo(l.intervalS, 6);
        },
      ),
    );
  });

  it('keeps the sheet within the width limit', () => {
    for (let cols = 1; cols <= 8; cols += 1)
      expect(cols * tileWidth(cols) + 4 * (cols + 1)).toBeLessThanOrEqual(MAX_SHEET_WIDTH_PX);
  });

  it('builds a filter that stamps times offset by the start', () => {
    const layout = sheetLayout({ durationS: 60, cols: 6, rows: 3, startS: 12 });
    const filter = contactSheetFilter({
      layout,
      cols: 6,
      rows: 3,
      fontFile: 'C:\\Windows\\Fonts\\arial.ttf',
    });
    expect(filter).toContain("text='%{pts\\:hms\\:12.000}'");
    expect(filter).toContain("fontfile='C\\:/Windows/Fonts/arial.ttf'");
    expect(filter.endsWith('tile=6x3:padding=4:margin=4:color=black')).toBe(true);
    const args = contactSheetArgs({ layout, cols: 6, rows: 3, video: 'in.mp4', output: 'out.jpg' });
    expect(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 4)).toEqual([
      '-ss',
      '12.000',
      '-t',
      '48.000',
    ]);
    expect(filterPath("a:b\\c'd")).toBe("a\\:b/c\\'d");
  });
});

describe('pickTab (P4)', () => {
  const tab = (id: string, url: string, type = 'page'): CdpTab => ({
    id,
    url,
    type,
    webSocketDebuggerUrl: `ws://x/${id}`,
  });
  it('returns a matching tab, preferring a visible one', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom('localhost:5170', 'example.com'),
            fc.constantFrom('visible', 'hidden', undefined),
            fc.constantFrom('page', 'service_worker'),
          ),
          { maxLength: 8 },
        ),
        (rows) => {
          const tabs = rows.map(([host, , type], i) => tab(String(i), `http://${host}/`, type));
          const vis = new Map<string, string>();
          rows.forEach(([, v], i) => {
            if (v) vis.set(String(i), v);
          });
          const picked = pickTab(tabs, 'localhost:5170', vis);
          const matching = tabs.filter(
            (t) => t.type === 'page' && t.url.includes('localhost:5170'),
          );
          if (matching.length === 0) expect(picked).toBeUndefined();
          else expect(matching).toContain(picked);
          if (matching.some((t) => vis.get(t.id) === 'visible'))
            expect(vis.get(picked?.id ?? '')).toBe('visible');
        },
      ),
    );
  });
});

describe('session folders', () => {
  it('are sortable and safe on every file system', () => {
    expect(sessionDirName('Colocación en mesa!', new Date(2026, 11, 2, 16, 4, 5))).toBe(
      '2026-12-02T16-04-05-colocacion-en-mesa',
    );
    expect(sanitizeLabel('***')).toBe('session');
  });
});
