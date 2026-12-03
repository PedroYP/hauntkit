/**
 * One-line labels on the surfaces while scanning (requirement 5.1): type, and
 * height above the floor when it is known ("Table · 74 cm", "Table?").
 * Labels never take touches (5.3); corrections go through the bar (UI-01).
 */
import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../geometry.ts';
import type { VisibleKind } from './surface-overlay.ts';

export const MAX_CHIPS = 6;
const CHIP_HEIGHT_PX = 26;

/** Width estimate for overlap checks, without reading layout every frame (13 px text). */
function estimateWidth(text: string): number {
  return text.length * 7 + 22;
}

export interface ChipItem {
  readonly key: string;
  readonly kind: VisibleKind;
  readonly doubt: boolean;
  readonly text: string;
  readonly world: Vec3;
}

export interface SurfaceChips {
  update(camera: Camera, items: readonly ChipItem[], enabled: boolean): void;
  /** Space the bar takes at the bottom: chips never sit under it. */
  setBottomInset(px: number): void;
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
  let bottomInset = 120;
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
      const visible: { item: ChipItem; x: number; y: number; d: number }[] = [];
      for (const item of items) {
        v.set(item.world[0], item.world[1], item.world[2]);
        const d = v.distanceTo(camPos);
        v.applyMatrix4(camera.matrixWorldInverse);
        if (v.z > 0) continue; // behind the viewer
        v.applyMatrix4(camera.projectionMatrix);
        if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
        const x = ((v.x + 1) / 2) * width;
        const y = ((1 - v.y) / 2) * height;
        if (y > height - bottomInset) continue;
        visible.push({ item, x, y, d });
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
        node.dataset.kind = item.kind;
        node.classList.toggle('hk-chip--doubt', item.doubt);
        node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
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
    setBottomInset(px) {
      bottomInset = px;
    },
    dispose() {
      window.removeEventListener('resize', onResize);
      layer.remove();
    },
  };
}
