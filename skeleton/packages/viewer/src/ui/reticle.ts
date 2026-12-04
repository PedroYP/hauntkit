/**
 * Placement reticle: a ring lying on the candidate surface (the hit pose's
 * local +Y is the surface normal). Coloured by the type of surface it
 * captured (floor, table, wall), or by orientation when the surface is unknown.
 */
import {
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from 'three';
import type { Vec3 } from '../geometry.ts';
import type { Candidate } from '../platform/adapter.ts';
import { SURFACE_COLOURS, type VisibleKind } from './surface-overlay.ts';

export interface Reticle {
  readonly object: Group;
  /**
   * `kind`: the surface the candidate lies on, which sets the colour (4.4).
   * `position`: a smoothed position to draw at (the 1€ filter, 4.2).
   */
  update(
    candidate: Candidate | undefined,
    visible: boolean,
    kind?: VisibleKind,
    position?: Vec3,
    /** Far candidates (T09): the ring grows with distance so it stays visible, and dims. */
    far?: { distanceM: number },
  ): void;
  setColors(horizontal: string, vertical: string): void;
  setKindColours(colours: Partial<Record<VisibleKind, string>>): void;
  /** One colour for the ring whatever the surface (an aiming tool's own), or none. */
  setTint(colour: string | undefined): void;
}

export function createReticle(): Reticle {
  const group = new Group();
  group.name = 'hk-reticle';
  group.visible = false;
  group.matrixAutoUpdate = false;

  const ringMaterial = new MeshBasicMaterial({
    color: 0xff7a1a,
    side: DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  });
  const ring = new Mesh(new RingGeometry(0.05, 0.065, 48).rotateX(-Math.PI / 2), ringMaterial);
  ring.renderOrder = 999;
  const dotMaterial = new MeshBasicMaterial({
    color: 0xffffff,
    side: DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  });
  const dot = new Mesh(new CircleGeometry(0.008, 24).rotateX(-Math.PI / 2), dotMaterial);
  dot.renderOrder = 999;
  group.add(ring, dot);

  const colors = { horizontal: new Color(0xff7a1a), vertical: new Color(0x82b1ff) };
  const kinds: Record<VisibleKind, Color> = {
    floor: new Color(SURFACE_COLOURS.floor),
    table: new Color(SURFACE_COLOURS.table),
    unknown: new Color(SURFACE_COLOURS.unknown),
    wall: new Color(SURFACE_COLOURS.wall),
    side: new Color(SURFACE_COLOURS.side),
  };
  let tint: Color | undefined;

  return {
    object: group,
    update(candidate, visible, kind, position, far) {
      group.visible = visible && candidate !== undefined;
      if (!candidate || !group.visible) return;
      const [x, y, z] = position ?? candidate.pose.position;
      const [qx, qy, qz, qw] = candidate.pose.orientation;
      group.position.set(x, y, z);
      group.quaternion.set(qx, qy, qz, qw);
      // About the same size on screen as a near ring 1.5 m away.
      group.scale.setScalar(far ? Math.max(1, far.distanceM / 1.5) : 1);
      ringMaterial.opacity = far ? 0.7 : 0.95;
      group.updateMatrix();
      ringMaterial.color.copy(
        tint ??
          (kind
            ? kinds[kind]
            : candidate.orientation === 'vertical'
              ? colors.vertical
              : colors.horizontal),
      );
    },
    setTint(colour) {
      tint = colour === undefined ? undefined : new Color(colour);
    },
    setColors(horizontal, vertical) {
      colors.horizontal.set(horizontal);
      colors.vertical.set(vertical);
    },
    setKindColours(next) {
      for (const [k, hex] of Object.entries(next) as [VisibleKind, string][]) kinds[k].set(hex);
    },
  };
}
