/**
 * The evacuation zone and the escape route, drawn on the floor in world coordinates.
 * The zone is a gold ring with a soft glow, a faint light column and sparks rising from
 * it, like the action zones in games. The route is a trail of gold dots from point to
 * point; in the drill a wave runs along it towards the zone and the next point pulses.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  RingGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three';

export type Vec3 = readonly [number, number, number];

const GOLD = new Color('#ffc23a');
const LIFT_M = 0.01;
const BEAM_M = 1.3;
const SPARKS = 110;
/** Point size in pixels for a spark 1 m away. */
const SPARK_PX = 34;
const TRAIL_STEP_M = 0.22;
const TRAIL_PX = 30;

const glow = (opacity: number): MeshBasicMaterial =>
  new MeshBasicMaterial({
    color: GOLD,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/** A canvas gradient as a texture: radial (disc) or vertical (light column). */
function gradientTexture(kind: 'radial' | 'vertical'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = kind === 'radial' ? 128 : 4;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grad =
      kind === 'radial'
        ? g.createRadialGradient(64, 64, 0, 64, 64, 64)
        : g.createLinearGradient(0, 128, 0, 0);
    if (kind === 'radial') {
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(0.75, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0.8)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const flat = (m: Mesh): Mesh => {
  m.rotation.x = -Math.PI / 2;
  return m;
};

export interface ZoneView {
  readonly root: Group;
  /** Shows the zone centred here (world, on the floor), or hides it. */
  place(at: Vec3 | undefined): void;
  /** `strong`: the drill is on and this is where to go. */
  update(timeS: number, strong: boolean): void;
}

export function createZone(radiusM: number): ZoneView {
  const root = new Group();
  root.name = 'zd-zone';
  root.visible = false;

  const ringMat = glow(0.95);
  const ring = flat(new Mesh(new RingGeometry(radiusM * 0.93, radiusM, 72), ringMat));
  ring.position.y = LIFT_M;
  const discMat = glow(0.5);
  discMat.map = gradientTexture('radial');
  const disc = flat(new Mesh(new CircleGeometry(radiusM, 72), discMat));
  disc.position.y = LIFT_M * 0.8;
  const pulseMat = glow(0);
  const pulse = flat(new Mesh(new RingGeometry(radiusM * 0.97, radiusM, 72), pulseMat));
  pulse.position.y = LIFT_M;
  const beamMat = glow(0.22);
  beamMat.map = gradientTexture('vertical');
  const beam = new Mesh(
    new CylinderGeometry(radiusM, radiusM, BEAM_M, 48, 1, true).translate(0, BEAM_M / 2, 0),
    beamMat,
  );

  // Sparks: each has an angle, a radius and a phase; the shader moves them up and fades them.
  const seeds = new Float32Array(SPARKS * 3);
  for (let i = 0; i < SPARKS; i++) {
    seeds[i * 3] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 1] = i % 3 === 0 ? Math.sqrt(Math.random()) : 0.82 + Math.random() * 0.18;
    seeds[i * 3 + 2] = Math.random();
  }
  const sparkGeometry = new BufferGeometry();
  sparkGeometry.setAttribute('position', new BufferAttribute(new Float32Array(SPARKS * 3), 3));
  sparkGeometry.setAttribute('seed', new BufferAttribute(seeds, 3));
  const sparkTime = { value: 0 };
  const sparkStrength = { value: 1 };
  const sparkMat = new ShaderMaterial({
    uniforms: {
      uTime: sparkTime,
      uRadius: { value: radiusM },
      uHeight: { value: BEAM_M },
      uSize: { value: SPARK_PX },
      uColor: { value: GOLD },
      uStrength: sparkStrength,
    },
    vertexShader: /* glsl */ `
      attribute vec3 seed;
      uniform float uTime, uRadius, uHeight, uSize;
      varying float vAlpha;
      void main() {
        float t = fract(uTime * (0.22 + 0.16 * seed.z) + seed.z);
        float a = seed.x + t * 0.9;
        float r = uRadius * seed.y * (1.0 - 0.25 * t);
        vec3 p = vec3(cos(a) * r, t * uHeight * (0.6 + 0.4 * seed.z), sin(a) * r);
        vAlpha = smoothstep(0.0, 0.1, t) * (1.0 - t);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize * (0.55 + 0.7 * fract(seed.z * 13.0)) / max(0.2, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vAlpha * uStrength;
        gl_FragColor = vec4(uColor * (1.0 + 0.6 * (1.0 - d * 2.0)), a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const sparks = new Points(sparkGeometry, sparkMat);
  sparks.frustumCulled = false;

  root.add(disc, ring, pulse, beam, sparks);

  return {
    root,
    place(at) {
      root.visible = at !== undefined;
      if (at) root.position.set(at[0], at[1], at[2]);
    },
    update(timeS, strong) {
      if (!root.visible) return;
      sparkTime.value = timeS;
      sparkStrength.value = strong ? 1.3 : 0.9;
      ringMat.opacity = 0.8 + 0.2 * Math.sin(timeS * 3);
      beamMat.opacity = strong ? 0.32 : 0.18;
      const k = (timeS / 1.6) % 1;
      pulse.scale.setScalar(1 + k * 0.55);
      pulseMat.opacity = (1 - k) * (strong ? 0.8 : 0.5);
    },
  };
}

export interface RouteView {
  readonly root: Group;
  /**
   * The route through `points` (world, on the floor), in order. Points with `dot` carry a
   * marker (the escape points); the trail stops `endGapM` short of the last point.
   */
  set(points: readonly { p: Vec3; dot: boolean }[], endGapM: number): void;
  /** Distance along the route of each point, as set. */
  along(): readonly number[];
  /**
   * `guide`: the drill is on, the wave runs and point `next` pulses; points before it and
   * the trail up to `doneM` dim.
   */
  update(timeS: number, guide: boolean, next: number, doneM: number): void;
}

export function createRoute(): RouteView {
  const root = new Group();
  root.name = 'zd-route';
  const ringGeometry = new RingGeometry(0.09, 0.13, 40);
  const dotGeometry = new CircleGeometry(0.045, 24);
  let markers: { group: Group; ring: MeshBasicMaterial; dot: MeshBasicMaterial }[] = [];
  let alongs: number[] = [];
  let trail: Points | undefined;
  const trailTime = { value: 0 };
  const trailGuide = { value: 0 };
  const trailDone = { value: -1 };
  const trailMat = new ShaderMaterial({
    uniforms: {
      uTime: trailTime,
      uGuide: trailGuide,
      uDone: trailDone,
      uSize: { value: TRAIL_PX },
      uColor: { value: GOLD },
    },
    vertexShader: /* glsl */ `
      attribute float along;
      uniform float uTime, uGuide, uDone, uSize;
      varying float vGlow;
      void main() {
        // Bright bands run forward along the route, towards the zone.
        float wave = pow(fract(along * 0.6 - uTime * 0.9), 6.0);
        float done = along < uDone ? 0.25 : 1.0;
        vGlow = (0.5 + uGuide * wave * 1.6) * done;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * (1.0 + uGuide * wave * 0.7) / max(0.2, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.15, d) * vGlow;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const clear = (): void => {
    for (const m of markers) {
      m.ring.dispose();
      m.dot.dispose();
      root.remove(m.group);
    }
    markers = [];
    if (trail) {
      trail.geometry.dispose();
      root.remove(trail);
      trail = undefined;
    }
  };

  return {
    root,
    set(route, endGapM) {
      clear();
      const points = route.map((r) => r.p);
      alongs = [];
      let total = 0;
      points.forEach((p, i) => {
        const q = points[i - 1];
        if (q) total += Math.hypot(p[0] - q[0], p[2] - q[2]);
        alongs.push(total);
      });
      for (const { p } of route.filter((r) => r.dot)) {
        const group = new Group();
        const ring = glow(0.7);
        const dot = glow(0.9);
        group.add(flat(new Mesh(ringGeometry, ring)), flat(new Mesh(dotGeometry, dot)));
        group.position.set(p[0], p[1] + LIFT_M, p[2]);
        root.add(group);
        markers.push({ group, ring, dot });
      }
      // The trail: a dot every TRAIL_STEP_M along each leg.
      const pos: number[] = [];
      const at: number[] = [];
      const end = total - endGapM;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const a0 = alongs[i - 1];
        const a1 = alongs[i];
        if (!a || !b || a0 === undefined || a1 === undefined || a1 - a0 < 1e-3) continue;
        for (let s = a0 + TRAIL_STEP_M * 0.6; s < Math.min(a1, end); s += TRAIL_STEP_M) {
          const k = (s - a0) / (a1 - a0);
          pos.push(
            a[0] + (b[0] - a[0]) * k,
            a[1] + (b[1] - a[1]) * k + LIFT_M * 1.5,
            a[2] + (b[2] - a[2]) * k,
          );
          at.push(s);
        }
      }
      if (at.length > 0) {
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute('along', new BufferAttribute(new Float32Array(at), 1));
        trail = new Points(g, trailMat);
        trail.frustumCulled = false;
        root.add(trail);
      }
    },
    along: () => alongs,
    update(timeS, guide, next, doneM) {
      trailTime.value = timeS;
      trailGuide.value = guide ? 1 : 0;
      trailDone.value = guide ? doneM : -1;
      markers.forEach((m, i) => {
        const isNext = guide && i === next;
        const passed = guide && i < next;
        const beat = isNext ? 1 + 0.35 * (0.5 + 0.5 * Math.sin(timeS * 6)) : 1;
        m.group.scale.setScalar(isNext ? beat * 1.4 : 1);
        m.ring.opacity = passed ? 0.2 : isNext ? 1 : 0.6;
        m.dot.opacity = passed ? 0.25 : 0.9;
      });
    },
  };
}

export interface SignsView {
  readonly root: Group;
  /** One sign per point (world, on the floor). */
  set(points: readonly Vec3[]): void;
  update(timeS: number): void;
}

/** Height of a sign's arrow tip above the floor: at eye level it shows across a room. */
const SIGN_TIP_M = 0.75;

/**
 * Safe-spot signs, big enough to see across a room (FN-036 follow-up: the pins alone were
 * hard to notice): a green ring on the floor, a faint light column and a green arrow that
 * floats above it, pointing down and bobbing.
 */
export function createSafeSigns(colour: string): SignsView {
  const root = new Group();
  root.name = 'zd-safe-signs';
  const tint = new Color(colour);
  const ringGeometry = new RingGeometry(0.26, 0.32, 56);
  const discGeometry = new CircleGeometry(0.26, 56);
  const headGeometry = new ConeGeometry(0.11, 0.2, 24).rotateX(Math.PI).translate(0, 0.1, 0);
  const shaftGeometry = new CylinderGeometry(0.035, 0.035, 0.24, 16).translate(0, 0.32, 0);
  const beamGeometry = new CylinderGeometry(0.05, 0.05, SIGN_TIP_M, 16, 1, true).translate(
    0,
    SIGN_TIP_M / 2,
    0,
  );
  const ringMat = glow(0.9);
  ringMat.color.copy(tint);
  const discMat = glow(0.18);
  discMat.color.copy(tint);
  const beamMat = glow(0.16);
  beamMat.color.copy(tint);
  // The arrow is opaque so it shows against a bright window too.
  const arrowMat = new MeshBasicMaterial({ color: tint });
  let signs: { arrow: Group; phase: number }[] = [];

  return {
    root,
    set(points) {
      root.clear();
      signs = points.map((p, i) => {
        const g = new Group();
        g.position.set(p[0], p[1] + LIFT_M, p[2]);
        const arrow = new Group();
        arrow.add(new Mesh(headGeometry, arrowMat), new Mesh(shaftGeometry, arrowMat));
        arrow.position.y = SIGN_TIP_M;
        g.add(
          flat(new Mesh(discGeometry, discMat)),
          flat(new Mesh(ringGeometry, ringMat)),
          new Mesh(beamGeometry, beamMat),
          arrow,
        );
        root.add(g);
        return { arrow, phase: i * 0.9 };
      });
    },
    update(timeS) {
      ringMat.opacity = 0.7 + 0.3 * Math.sin(timeS * 3);
      for (const s of signs) {
        s.arrow.position.y = SIGN_TIP_M + 0.06 * Math.sin(timeS * 2.4 + s.phase);
        s.arrow.rotation.y = timeS * 0.8 + s.phase;
      }
    },
  };
}
