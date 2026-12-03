/**
 * Faint fills for the surfaces the viewer understood (requirement 5.1), so
 * people see what was detected and how it was classified. Drawn only while
 * scanning; geometry is rebuilt only when a surface's published geometry changes.
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  Shape,
  ShapeGeometry,
} from 'three';
import type { SurfaceKind } from '../surfaces/classify.ts';
import type { PlaneObservation } from '../surfaces/observation.ts';

export type VisibleKind = Exclude<SurfaceKind, 'ignored'>;

export const SURFACE_COLOURS: Readonly<Record<VisibleKind, string>> = {
  floor: '#ff7a1a',
  table: '#ffd166',
  wall: '#82b1ff',
  side: '#b39ddb',
};

export interface OverlayItem {
  readonly key: string;
  readonly kind: VisibleKind;
  readonly doubt: boolean;
  readonly plane: PlaneObservation;
  readonly version: number;
}

export interface SurfaceOverlay {
  readonly object: Group;
  update(items: readonly OverlayItem[], visible: boolean): void;
  setColours(colours: Partial<Record<VisibleKind, string>>): void;
  dispose(): void;
}

interface Entry {
  group: Group;
  fill: Mesh<ShapeGeometry, MeshBasicMaterial>;
  line: LineLoop<BufferGeometry, LineBasicMaterial>;
  occluder: Mesh<ShapeGeometry, MeshBasicMaterial>;
  version: number;
  builtMs: number;
}

const LIFT_M = 0.003;
/**
 * A growing plane is re-triangulated at most this often (the platform grows
 * planes almost every frame while scanning; FN-014).
 */
const REBUILD_MIN_INTERVAL_MS = 250;

function shapeOf(plane: PlaneObservation): ShapeGeometry {
  const shape = new Shape();
  plane.polygon.forEach(([x, z], i) => {
    // Shape space (x, y) → after rotateX(−π/2) → plane space (x, 0, −y).
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  return new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, LIFT_M, 0);
}

function outlineOf(plane: PlaneObservation): BufferGeometry {
  const g = new BufferGeometry();
  const pts = plane.polygon.flatMap(([x, z]) => [x, LIFT_M * 2, z]);
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return g;
}

export function createSurfaceOverlay(): SurfaceOverlay {
  const root = new Group();
  root.name = 'hk-surface-overlay';
  root.visible = false;
  const colours: Record<VisibleKind, Color> = {
    floor: new Color(SURFACE_COLOURS.floor),
    table: new Color(SURFACE_COLOURS.table),
    wall: new Color(SURFACE_COLOURS.wall),
    side: new Color(SURFACE_COLOURS.side),
  };
  const entries = new Map<string, Entry>();

  const place = (e: Entry, plane: PlaneObservation): void => {
    const [x, y, z] = plane.pose.position;
    const [qx, qy, qz, qw] = plane.pose.orientation;
    e.group.position.set(x, y, z);
    e.group.quaternion.set(qx, qy, qz, qw);
  };

  const remove = (key: string, e: Entry): void => {
    root.remove(e.group);
    e.fill.geometry.dispose();
    e.fill.material.dispose();
    e.line.geometry.dispose();
    e.line.material.dispose();
    e.occluder.material.dispose();
    entries.delete(key);
  };

  return {
    object: root,
    update(items, visible) {
      root.visible = visible;
      if (!visible) return;
      const keep = new Set(items.map((i) => i.key));
      for (const [key, e] of entries) if (!keep.has(key)) remove(key, e);
      for (const item of items) {
        let e = entries.get(item.key);
        if (!e) {
          const fill = new Mesh(
            shapeOf(item.plane),
            new MeshBasicMaterial({
              transparent: true,
              depthWrite: false,
              side: DoubleSide,
            }),
          );
          const line = new LineLoop(
            outlineOf(item.plane),
            new LineBasicMaterial({ transparent: true, depthWrite: false }),
          );
          // Depth only, drawn in the opaque pass before every translucent fill.
          const occluder = new Mesh(
            fill.geometry,
            new MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: DoubleSide }),
          );
          occluder.renderOrder = -1;
          const group = new Group();
          group.add(occluder, fill, line);
          root.add(group);
          e = { group, fill, line, occluder, version: item.version, builtMs: performance.now() };
          entries.set(item.key, e);
        } else if (
          e.version !== item.version &&
          performance.now() - e.builtMs >= REBUILD_MIN_INTERVAL_MS
        ) {
          e.fill.geometry.dispose();
          e.fill.geometry = shapeOf(item.plane);
          e.line.geometry.dispose();
          e.line.geometry = outlineOf(item.plane);
          e.version = item.version;
          e.builtMs = performance.now();
        }
        place(e, item.plane);
        // A table hides what lies under it: without depth, the floor's fill showed
        // through the table top on the phone (FN-017).
        e.occluder.visible = item.kind === 'table';
        e.occluder.geometry = e.fill.geometry;
        const colour = colours[item.kind];
        e.fill.material.color.copy(colour);
        e.fill.material.opacity = item.doubt ? 0.1 : 0.18;
        e.line.material.color.copy(colour);
        e.line.material.opacity = item.doubt ? 0.35 : 0.6;
      }
    },
    setColours(next) {
      for (const [kind, hex] of Object.entries(next) as [VisibleKind, string][])
        colours[kind].set(hex);
    },
    dispose() {
      for (const [key, e] of entries) remove(key, e);
      root.removeFromParent();
    },
  };
}
