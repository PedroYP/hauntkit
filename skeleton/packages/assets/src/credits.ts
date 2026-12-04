/**
 * Credits (requirement 4.4; property AS7; ADR-008). Each asset says who made it and
 * under what license, so an app can show it: CC BY asks for it. Pure.
 */
import type { AssetManifest } from './schema.ts';

export interface AssetCredit {
  readonly title: string;
  readonly author: string;
  readonly license: string;
  readonly sourceUrl?: string;
  readonly attribution?: string;
}

export function creditOf(asset: AssetManifest): AssetCredit {
  const p = asset.provenance;
  return {
    title: asset.title,
    author: p.author,
    license: p.license,
    ...(p.sourceUrl ? { sourceUrl: p.sourceUrl } : {}),
    ...(p.attribution ? { attribution: p.attribution } : {}),
  };
}

/**
 * One line: the license's own attribution text when there is one, otherwise
 * "title · author · license", with the source's host when there is one. The words come
 * from the asset (they are what the license asks to show), not from the app's strings.
 */
export function creditLine(c: AssetCredit): string {
  if (c.attribution) return `${c.attribution} · ${c.license}`;
  const parts = [c.title, c.author, c.license];
  if (c.sourceUrl) {
    try {
      parts.push(new URL(c.sourceUrl).host);
    } catch {
      parts.push(c.sourceUrl);
    }
  }
  return parts.join(' · ');
}
