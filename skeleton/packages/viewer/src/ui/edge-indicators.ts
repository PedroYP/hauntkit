/**
 * Arrows on the screen edge for targets that are off screen (rule UI-09).
 * Updated every frame from the camera; sizes are read only on resize.
 */
import { Vector3, type Camera } from 'three';
import type { Translator } from '../i18n/strings.ts';
import { edgePlacement, type Insets } from './edge.ts';

export interface EdgeTarget {
  /** World position of the target, read every frame. */
  position: () => Vector3 | undefined;
  /** i18n key of a short label shown next to the arrow. */
  label?: string;
  icon?: string;
}

export interface EdgeIndicators {
  track(id: string, target: EdgeTarget): () => void;
  update(camera: Camera): void;
  setEnabled(enabled: boolean): void;
  /** Space the bar takes at each edge (bottom, or a side in landscape): arrows stay out of it. */
  setInsets(insets: Insets): void;
  dispose(): void;
}

interface Entry {
  target: EdgeTarget;
  node: HTMLElement;
  arrow: HTMLElement;
  text: HTMLElement;
}

const MARGIN_PX = 28;

export function createEdgeIndicators(overlay: HTMLElement, i18n: Translator): EdgeIndicators {
  const layer = document.createElement('div');
  layer.className = 'hk-edges';
  layer.setAttribute('aria-hidden', 'true');
  overlay.appendChild(layer);

  const entries = new Map<string, Entry>();
  let width = window.innerWidth;
  let height = window.innerHeight;
  let bar: Insets = { top: 0, right: 0, bottom: 120, left: 0 };
  let enabled = true;
  const onResize = (): void => {
    width = window.innerWidth;
    height = window.innerHeight;
  };
  window.addEventListener('resize', onResize);
  const view = new Vector3();

  const paintLabels = (): void => {
    for (const e of entries.values())
      e.text.textContent = e.target.label ? i18n.t(e.target.label) : '';
  };
  const unsubscribe = i18n.onChange(paintLabels);

  return {
    track(id, target) {
      entries.get(id)?.node.remove();
      const node = document.createElement('div');
      node.className = 'hk-edge';
      node.hidden = true;
      const arrow = document.createElement('span');
      arrow.className = 'hk-edge__arrow';
      arrow.textContent = '➤';
      const text = document.createElement('span');
      text.className = 'hk-edge__label';
      node.append(arrow, text);
      layer.appendChild(node);
      entries.set(id, { target, node, arrow, text });
      paintLabels();
      return () => {
        node.remove();
        entries.delete(id);
      };
    },
    update(camera) {
      const insets: Insets = {
        top: bar.top + MARGIN_PX + 40,
        right: bar.right + MARGIN_PX,
        bottom: bar.bottom + MARGIN_PX,
        left: bar.left + MARGIN_PX,
      };
      for (const e of entries.values()) {
        const world = enabled ? e.target.position() : undefined;
        if (!world) {
          e.node.hidden = true;
          continue;
        }
        view.copy(world).applyMatrix4(camera.matrixWorldInverse);
        const behind = view.z > 0;
        view.applyMatrix4(camera.projectionMatrix);
        const p = edgePlacement({ ndcX: view.x, ndcY: view.y, behind, width, height, insets });
        e.node.hidden = !p.visible;
        if (!p.visible) continue;
        e.node.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        e.arrow.style.transform = `rotate(${p.angle.toFixed(3)}rad)`;
        // Keep the label inside the screen: put it on the side facing the centre.
        e.node.classList.toggle('hk-edge--label-left', p.x > width / 2);
      }
    },
    setEnabled(next) {
      enabled = next;
      if (!next) for (const e of entries.values()) e.node.hidden = true;
    },
    setInsets(next) {
      bar = next;
    },
    dispose() {
      unsubscribe();
      window.removeEventListener('resize', onResize);
      layer.remove();
    },
  };
}
