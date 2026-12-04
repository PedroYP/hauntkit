/**
 * One-line labels on the surfaces while scanning (requirement 5.1): type, and
 * height above the floor when it is known ("Table · 74 cm", "Table?").
 * Labels never take touches (5.3); corrections go through the bar (UI-01).
 */
import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../geometry.ts';
import type { Insets } from './edge.ts';
import type { VisibleKind } from './surface-overlay.ts';

export const MAX_CHIPS = 6;
const CHIP_HEIGHT_PX = 26;

/** Width estimate for overlap checks, without reading layout every frame (13 px text). */
function estimateWidth(text: string): number {
  return text.length * 7 + 22;
}

export interface ChipItem {
  readonly key: string;
  /** A surface kind (coloured by the stylesheet), or any app kind with a `colour`. */
  readonly kind: VisibleKind | (string & {});
  /** Border colour; overrides the kind's (marks, T09). */
  readonly colour?: string;
  readonly doubt: boolean;
  readonly text: string;
  /** Centre of the surface: the preferred place for the label. */
  readonly world: Vec3;
  /**
   * Other points inside the surface, used when the centre is off screen: on the
   * phone, the centre of a large floor is usually out of view (FN-014).
   */
  readonly alternates?: readonly Vec3[];
}

/** Labels keep this far from the screen centre, where the reticle is. */
const RETICLE_CLEARANCE_PX = 56;
const EDGE_MARGIN_PX = 6;

export interface SurfaceChips {
  update(camera: Camera, items: readonly ChipItem[], enabled: boolean): void;
  /** Space the bar takes at each edge (bottom, or a side in landscape): chips stay out of it. */
  setInsets(insets: Insets): void;
  dispose(): void;
}

export function createSurfaceChips(overlay: HTMLElement): SurfaceChips {
  const layer = document.createElement('div');
  layer.className = 'hk-chips';
  layer.setAttribute('aria-hidden', 'true');
  overlay.appendChild(layer);
  const nodes = new Map<string, HTMLElement>();
  let width = window.innerWidth;
  let height = window.innerHeight;
  let bar: Insets = { top: 0, right: 0, bottom: 120, left: 0 };
  const onResize = (): void => {
    width = window.innerWidth;
    height = window.innerHeight;
  };
  window.addEventListener('resize', onResize);
  const v = new Vector3();
  const camPos = new Vector3();

  const hideAll = (): void => {
    for (const n of nodes.values()) n.hidden = true;
  };

  return {
    update(camera, items, enabled) {
      if (!enabled) {
        hideAll();
        return;
      }
      camera.getWorldPosition(camPos);
      /** Screen position of a world point, or undefined when it cannot carry a label. */
      const place = (p: Vec3): { x: number; y: number; d: number } | undefined => {
        v.set(p[0], p[1], p[2]);
        const d = v.distanceTo(camPos);
        v.applyMatrix4(camera.matrixWorldInverse);
        if (v.z > 0) return undefined; // behind the viewer
        v.applyMatrix4(camera.projectionMatrix);
        if (Math.abs(v.x) > 0.92 || Math.abs(v.y) > 0.95) return undefined;
        const x = ((v.x + 1) / 2) * width;
        const y = ((1 - v.y) / 2) * height;
        if (y > height - bar.bottom || x > width - bar.right || x < bar.left) return undefined;
        if (Math.hypot(x - width / 2, y - height / 2) < RETICLE_CLEARANCE_PX) return undefined;
        return { x, y, d };
      };
      const visible: { item: ChipItem; x: number; y: number; d: number }[] = [];
      for (const item of items) {
        let at = place(item.world);
        if (!at && item.alternates) {
          // The visible point of the surface nearest the screen centre (outside the reticle).
          for (const p of item.alternates) {
            const q = place(p);
            if (!q) continue;
            const score = Math.hypot(q.x - width / 2, q.y - height / 2);
            const best = at ? Math.hypot(at.x - width / 2, at.y - height / 2) : Infinity;
            if (score < best) at = q;
          }
        }
        if (at) visible.push({ item, ...at });
      }
      visible.sort((a, b) => a.d - b.d);
      // Nearest first; a chip that would overlap a nearer one is skipped (two planes
      // 2 cm apart, such as a picture on a wall, otherwise stack their labels).
      const boxes: { x: number; y: number; w: number }[] = [];
      const chosen = visible.filter(({ item, x, y }) => {
        const w = estimateWidth(item.text);
        const clash = boxes.some(
          (b) => Math.abs(b.y - y) < CHIP_HEIGHT_PX && Math.abs(b.x - x) < (b.w + w) / 2,
        );
        if (clash || boxes.length >= MAX_CHIPS) return false;
        boxes.push({ x, y, w });
        return true;
      });
      const shown = new Set<string>();
      for (const { item, x, y } of chosen) {
        let node = nodes.get(item.key);
        if (!node) {
          node = document.createElement('span');
          node.className = 'hk-chip';
          layer.appendChild(node);
          nodes.set(item.key, node);
        }
        if (node.textContent !== item.text) node.textContent = item.text;
        // Keep the whole label on screen (FN-014: "Suelo" was cut at the right edge).
        const half = estimateWidth(item.text) / 2 + EDGE_MARGIN_PX;
        // Beside the bar when it is a side column (UI-13).
        const cx = Math.min(Math.max(x, bar.left + half), width - bar.right - half);
        // And vertically: below the top edge, above the bar (FN-016: labels touched the top).
        const halfH = CHIP_HEIGHT_PX / 2 + EDGE_MARGIN_PX;
        const cy = Math.min(Math.max(y, bar.top + halfH), height - bar.bottom - halfH);
        node.dataset.kind = item.kind;
        node.style.borderLeftColor = item.colour ?? '';
        node.classList.toggle('hk-chip--doubt', item.doubt);
        node.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
        node.hidden = false;
        shown.add(item.key);
      }
      for (const [key, node] of nodes) {
        if (shown.has(key)) continue;
        if (items.some((i) => i.key === key)) node.hidden = true;
        else {
          node.remove();
          nodes.delete(key);
        }
      }
    },
    setInsets(next) {
      bar = next;
    },
    dispose() {
      window.removeEventListener('resize', onResize);
      layer.remove();
    },
  };
}
