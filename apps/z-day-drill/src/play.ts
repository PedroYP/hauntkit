/**
 * Z-Day Drill in AR, step by step. A guide card over the scene explains each step:
 * 1 the dangers (windows, balconies, cornices, cables, poles, lifts, glass, shelves),
 * 2 the safe spots, 3 the escape points on the floor, 4 the evacuation zone, a gold ring
 * with rising sparks. Then the drill: the phone shakes and zombies rise at every danger;
 * the person drops, covers and holds on in a safe spot, then follows the lit escape
 * points to the zone before time runs out. A card says how it went.
 */
import {
  createARApp,
  createCrowdModule,
  createMarksModule,
  type ARAppContext,
  type Mark,
} from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import './guide.css';
import { Vector3 } from 'three';
import { ART, type ArtId } from './guide-art.ts';
import { createGuide, type Card, type Guide, type Tone } from './guide.ts';
import en from './locales/en.json';
import es from './locales/es.json';
import { DRILL, formatTime, keepBest, timeAllowedS } from './score.ts';
import { createRoute, createSafeSigns, createZone, type Vec3 } from './zone.ts';
import { loadZombie, type Zombie } from './zombie.ts';

type Kind = 'danger' | 'safe' | 'route' | 'zone';
interface Step {
  kind: Kind;
  icon: string;
  colour: string;
  /** Dangers and safe spots can be on walls; escape points and the zone are on the floor. */
  surface: 'any' | 'horizontal';
  tone: Tone;
  /** Marks needed before the next step (0: the step can be skipped). */
  min: number;
  /** Only one: a new mark replaces the old one. */
  one?: boolean;
  art: readonly ArtId[];
}

const STEPS: readonly Step[] = [
  {
    kind: 'danger',
    icon: '⚠',
    colour: '#e8503a',
    surface: 'any',
    tone: 'danger',
    min: 1,
    art: ['window', 'balcony', 'cornice', 'cables', 'pole', 'elevator', 'glass', 'shelf'],
  },
  {
    kind: 'safe',
    icon: '🛡',
    colour: '#3ccf7a',
    surface: 'any',
    tone: 'safe',
    min: 0,
    art: ['column', 'table', 'sign'],
  },
  {
    kind: 'route',
    icon: '👣',
    colour: '#ffc23a',
    surface: 'horizontal',
    tone: 'route',
    min: 0,
    art: ['corridor', 'stairs', 'out'],
  },
  {
    kind: 'zone',
    icon: '⭐',
    colour: '#ffc23a',
    surface: 'horizontal',
    tone: 'zone',
    min: 1,
    one: true,
    art: ['family', 'open', 'away'],
  },
];
/** The step after the last one: everything is marked. */
const READY = STEPS.length;

const marks = createMarksModule({
  kinds: STEPS.map((s) => ({
    id: s.kind,
    label: `app.mark.${s.kind}.label`,
    icon: s.icon,
    colour: s.colour,
  })),
  surface: 'any',
});
const crowds = createCrowdModule();
const zone = createZone(DRILL.zoneRadiusM);
const route = createRoute();
const signs = createSafeSigns('#3ccf7a');

type Phase = 'setup' | 'countdown' | 'shaking' | 'evacuate' | 'done';
interface XZ {
  x: number;
  z: number;
}
interface Run {
  startedMs: number;
  allowedS: number;
  dangerS: number;
  inDanger: boolean;
  /** Seconds held on in a safe spot while it shakes. */
  heldS: number;
  holding: boolean;
  lastBuzzMs: number;
  dangers: XZ[];
  safes: Vec3[];
  /** The escape points in order, then the zone's centre. */
  targets: Vec3[];
  /** The target to reach next. */
  next: number;
  untrack: (() => void)[];
  crowdIds: string[];
}

const AIM = 'zd-steps';
const STEP_LEVEL = 'zd-step';
const READY_LEVEL = 'zd-ready';
const DRILL_LEVEL = 'zd-drill';

let guide: Guide | undefined;
let zombie: Promise<Zombie | undefined> | undefined;
let phase: Phase = 'setup';
let step = 0;
/** Steps whose guide card was shown already. */
const guided = new Set<number>();
let run: Run | undefined;
let lastLineMs = 0;
const cam = new Vector3();

const xz = (p: Vec3): XZ => ({ x: p[0], z: p[2] });
const dist = (a: XZ, b: XZ): number => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (p: XZ, list: readonly Vec3[]): number =>
  list.reduce((d, q) => Math.min(d, dist(p, xz(q))), Infinity);
const of = (kind: Kind): Mark[] => marks.list().filter((m) => m.kind === kind);
const here = (ctx: ARAppContext): XZ => {
  ctx.camera.getWorldPosition(cam);
  return { x: cam.x, z: cam.z };
};
/** A mark's place on the floor (a danger on a wall drops to the floor below it). */
const onFloor = (ctx: ARAppContext, m: Mark): Vec3 => {
  const w = marks.worldOf(m);
  return m.orientation === 'horizontal' ? w : [w[0], ctx.floorY() ?? w[1], w[2]];
};
const floorVec = (ctx: ARAppContext, p: Vec3): Vector3 =>
  new Vector3(p[0], ctx.floorY() ?? p[1], p[2]);
const vibrate = (pattern: number | number[]): void => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // no vibration on this device
  }
};
const toMenu = (ctx: ARAppContext): void => {
  location.href = `./index.html?lang=${ctx.i18n.lang}`;
};

/** The zone and the route as marked (in the drill the route keeps its own start). */
function drawMarks(ctx: ARAppContext): void {
  const z = of('zone')[0];
  const at = z ? onFloor(ctx, z) : undefined;
  zone.place(at);
  signs.set(of('safe').map((m) => onFloor(ctx, m)));
  if (phase === 'evacuate') return;
  const points = of('route').map((m) => ({ p: onFloor(ctx, m), dot: true }));
  route.set(at ? [...points, { p: at, dot: false }] : points, at ? DRILL.zoneRadiusM : 0);
}

function stepCard(ctx: ARAppContext, i: number): Card {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const s = STEPS[i];
  if (!s)
    return {
      tone: 'zone',
      kicker: t('app.ready.kicker.label'),
      title: t('app.ready.title'),
      lead: t('app.ready.lead.body'),
      slides: [
        { art: ART.table, caption: t('app.ready.cover.title') },
        { art: ART.corridor, caption: t('app.ready.follow.title') },
        { art: ART.family, caption: t('app.ready.zone.title') },
      ],
      tap: t('app.guide.tap.body'),
    };
  return {
    tone: s.tone,
    kicker: t('app.guide.step.label', { n: i + 1, total: STEPS.length }),
    title: t(`app.step.${s.kind}.title`),
    lead: t(`app.step.${s.kind}.body`),
    slides: s.art.map((a) => ({ art: ART[a], caption: t(`app.art.${a}.title`) })),
    tap: t('app.guide.tap.body'),
  };
}

/** Goes to step `i`; `explain` shows its guide card the first time. */
function goStep(ctx: ARAppContext, i: number, explain: boolean): void {
  step = i;
  ctx.ui.menu.close(STEP_LEVEL);
  ctx.ui.menu.close(READY_LEVEL);
  ctx.setAiming(AIM, false);
  if (explain && !guided.has(i) && guide) {
    guided.add(i);
    void guide.show(stepCard(ctx, i)).then(() => {
      if (phase === 'setup' && step === i) openStep(ctx);
    });
    return;
  }
  openStep(ctx);
}

function add(ctx: ARAppContext, s: Step): void {
  const before = of(s.kind);
  const r = marks.add(s.kind);
  if (r === 'no-target') {
    ctx.ui.notice('viewer.marks.noTarget.toast');
    return;
  }
  if (typeof r !== 'object') {
    ctx.ui.notice('viewer.marks.full.toast', { n: 200 });
    return;
  }
  if (s.one) for (const m of before) marks.remove(m.id);
  vibrate(25);
  ctx.ui.notice(`app.step.${s.kind}.added.toast`, { n: of(s.kind).length });
}

/** Opens the bar for the current step: mark, undo, back, next. */
function openStep(ctx: ARAppContext): void {
  if (phase !== 'setup' || guide?.isOpen() || !ctx.placed()) return;
  ctx.ui.menu.close(STEP_LEVEL);
  ctx.ui.menu.close(READY_LEVEL);
  const i = step;
  const s = STEPS[i];
  if (!s) {
    openReady(ctx);
    return;
  }
  const t = ctx.i18n.t.bind(ctx.i18n);
  const count = (): number => of(s.kind).length;
  // A tap in the scene marks too: that is what people tried first (FN-036).
  // The reticle takes the step's colour.
  ctx.setAiming(AIM, true, s.surface, { onTap: () => add(ctx, s), colour: s.colour });
  ctx.ui.menu.open({
    id: STEP_LEVEL,
    noBack: true,
    title: () =>
      t('app.step.level.title', {
        n: i + 1,
        total: STEPS.length,
        name: t(`app.step.${s.kind}.label`),
      }),
    legend: () => t(`app.step.${s.kind}.legend`, { n: count() }),
    items: () => [
      {
        type: 'button',
        icon: s.icon,
        label: `app.step.${s.kind}.mark.label`,
        onPress: () => add(ctx, s),
      },
      {
        type: 'button',
        icon: '↶',
        label: 'app.step.undo.label',
        disabled: () => {
          const all = marks.list();
          return all[all.length - 1]?.kind !== s.kind;
        },
        onPress: () => void marks.undo(),
      },
      ...(i > 0
        ? [
            {
              type: 'button' as const,
              icon: '←',
              label: 'app.step.back.label',
              onPress: () => goStep(ctx, i - 1, false),
            },
          ]
        : []),
      {
        type: 'button',
        icon: '→',
        label: () =>
          t(
            count() === 0 && s.min === 0
              ? 'app.step.skip.label'
              : i === READY - 1
                ? 'app.step.done.label'
                : 'app.step.next.label',
          ),
        disabled: () => count() < s.min,
        onPress: () => goStep(ctx, i + 1, true),
      },
    ],
  });
}

function openReady(ctx: ARAppContext): void {
  ctx.setAiming(AIM, false);
  ctx.ui.menu.open({
    id: READY_LEVEL,
    noBack: true,
    title: 'app.ready.level.title',
    legend: () =>
      ctx.i18n.t('app.ready.legend', {
        danger: of('danger').length,
        safe: of('safe').length,
        route: of('route').length,
      }),
    items: [
      {
        type: 'button',
        icon: '⚡',
        label: 'app.drill.start.label',
        onPress: () => startDrill(ctx),
      },
      {
        type: 'button',
        icon: '✎',
        label: 'app.ready.edit.label',
        onPress: () => goStep(ctx, 0, false),
      },
      { type: 'button', icon: '☰', label: 'app.drill.menu.label', onPress: () => toMenu(ctx) },
    ],
  });
}

function startDrill(ctx: ARAppContext): void {
  if (phase !== 'setup') return;
  const z = of('zone')[0];
  if (of('danger').length === 0 || !z) {
    ctx.ui.notice('app.drill.need.toast');
    return;
  }
  // Starting inside the zone would end the drill at once.
  if (dist(here(ctx), xz(marks.worldOf(z))) < DRILL.zoneM + 0.5) {
    ctx.ui.notice('app.drill.away.toast', {}, 4000);
    return;
  }
  ctx.ui.menu.close(READY_LEVEL);
  for (const c of crowds.list()) c.remove();
  phase = 'countdown';
  let n = 3;
  const tick = (): void => {
    if (phase !== 'countdown') return;
    if (n > 0) {
      guide?.flash(String(n), 'zone', 900);
      vibrate(40);
      n -= 1;
      setTimeout(tick, 1000);
      return;
    }
    void quake(ctx);
  };
  tick();
}

async function quake(ctx: ARAppContext): Promise<void> {
  const start = here(ctx);
  const dangers = of('danger').map((m) => xz(onFloor(ctx, m)));
  // Only shelter a few steps away; with none, you hold on where you are.
  const safes = of('safe')
    .map((m) => onFloor(ctx, m))
    .filter((p) => dist(start, xz(p)) <= DRILL.safeNearM);
  const targets = [...of('route'), ...of('zone')].map((m) => onFloor(ctx, m));
  const z = await zombie;
  if (phase !== 'countdown') return;
  const crowdIds: string[] = [];
  if (z) {
    dangers.forEach((d, i) => {
      // A danger on a wall: the zombies stand on the floor in front of it, towards you.
      const len = Math.hypot(start.x - d.x, start.z - d.z) || 1;
      const stepM = Math.min(0.6, len / 2);
      const at = {
        x: d.x + ((start.x - d.x) / len) * stepM,
        z: d.z + ((start.z - d.z) / len) * stepM,
      };
      const id = `zd-zombies-${i}`;
      crowds.add({
        id,
        source: z.source,
        parent: ctx.scene,
        at: [at.x, 0, at.z],
        ground: 'floor',
        formation: {
          kind: 'cluster',
          count: DRILL.zombiesPerDanger,
          spacingM: 0.55,
          radiusM: 0.7,
          // They face you, in the crowd's own frame.
          facing: [start.x - at.x, start.z - at.z],
          scaleJitter: 0.08,
          seed: 17 + i,
        },
        motion: { kind: 'vat', clip: z.clip },
      });
      crowdIds.push(id);
    });
  }
  // The way: to the nearest safe spot, then along the escape points to the zone.
  let wayM = 0;
  let from = start;
  const safe = safes.reduce<Vec3 | undefined>(
    (best, s) => (!best || dist(start, xz(s)) < dist(start, xz(best)) ? s : best),
    undefined,
  );
  if (safe) {
    wayM += dist(start, xz(safe));
    from = xz(safe);
  }
  for (const p of targets) {
    wayM += dist(from, xz(p));
    from = xz(p);
  }
  const nearestSafe = (): Vec3 | undefined => {
    const me = here(ctx);
    return safes.reduce<Vec3 | undefined>(
      (best, s) => (!best || dist(me, xz(s)) < dist(me, xz(best)) ? s : best),
      undefined,
    );
  };
  const untrack = [
    ctx.ui.edge.track('zd-safe', {
      label: 'app.mark.safe.label',
      icon: '🛡',
      position: () => {
        const s = phase === 'shaking' && !run?.holding ? nearestSafe() : undefined;
        return s ? floorVec(ctx, s) : undefined;
      },
    }),
    ctx.ui.edge.track('zd-next', {
      label: 'app.drill.next.label',
      icon: '👣',
      position: () => {
        const p = phase === 'evacuate' && run ? run.targets[run.next] : undefined;
        return p ? floorVec(ctx, p) : undefined;
      },
    }),
  ];
  run = {
    startedMs: performance.now(),
    allowedS: timeAllowedS(wayM) + DRILL.holdS,
    dangerS: 0,
    inDanger: false,
    heldS: 0,
    holding: false,
    lastBuzzMs: 0,
    dangers,
    safes,
    targets,
    next: 0,
    untrack,
    crowdIds,
  };
  phase = 'shaking';
  guide?.shaking(true);
  guide?.flash(ctx.i18n.t('app.drill.quake.title'), 'danger', 1800);
  vibrate([600, 120, 400, 120, 700]);
  if (safes.length === 0)
    setTimeout(() => {
      if (phase === 'shaking') guide?.flash(ctx.i18n.t('app.drill.cover.title'), 'safe', 1800);
    }, 1900);
  ctx.events.push('drill-start', {
    dangers: dangers.length,
    safes: safes.length,
    escapePoints: targets.length - 1,
    allowedS: run.allowedS,
  });
  openDrillLevel(ctx);
}

function drillLegend(ctx: ARAppContext): string {
  if (!run) return '';
  const t = ctx.i18n.t.bind(ctx.i18n);
  const time = formatTime(run.allowedS - (performance.now() - run.startedMs) / 1000);
  const me = here(ctx);
  if (run.inDanger) return t('app.drill.danger.legend', { time });
  if (phase === 'shaking')
    return run.holding
      ? t('app.drill.hold.legend', { time, n: Math.max(1, Math.ceil(DRILL.holdS - run.heldS)) })
      : t('app.drill.safe.legend', { time, m: nearest(me, run.safes).toFixed(1) });
  const z = run.targets[run.targets.length - 1];
  return t('app.drill.follow.legend', { time, m: z ? dist(me, xz(z)).toFixed(1) : '?' });
}

function openDrillLevel(ctx: ARAppContext): void {
  ctx.ui.menu.open({
    id: DRILL_LEVEL,
    noBack: true,
    title: () =>
      ctx.i18n.t(phase === 'shaking' ? 'app.drill.shake.title' : 'app.drill.evacuate.title'),
    legend: () => drillLegend(ctx),
    items: [
      {
        type: 'button',
        icon: '■',
        label: 'app.drill.stop.label',
        onPress: () => backToReady(ctx, true),
      },
    ],
  });
}

/** The shaking stops: follow the escape points to the zone. */
function evacuate(ctx: ARAppContext): void {
  if (!run) return;
  phase = 'evacuate';
  guide?.shaking(false);
  vibrate(0);
  const me = here(ctx);
  const first = run.targets[0];
  const y = ctx.floorY() ?? (first ? first[1] : cam.y - 1.4);
  const last = run.targets.length - 1;
  route.set(
    [{ p: [me.x, y, me.z], dot: false }, ...run.targets.map((p, i) => ({ p, dot: i < last }))],
    DRILL.zoneRadiusM,
  );
  guide?.flash(ctx.i18n.t('app.drill.go.title'), 'zone', 2200);
  vibrate([80, 60, 80]);
  ctx.events.push('drill-evacuate', { heldS: Math.round(run.heldS * 10) / 10 });
  ctx.ui.menu.refresh();
}

function stopTracking(): void {
  if (!run) return;
  for (const u of run.untrack) u();
  run.untrack = [];
}

function finish(ctx: ARAppContext, safe: boolean, elapsedS: number): void {
  if (!run) return;
  const t = ctx.i18n.t.bind(ctx.i18n);
  phase = 'done';
  const danger = Math.round(run.dangerS);
  stopTracking();
  guide?.shaking(false);
  ctx.ui.menu.close(DRILL_LEVEL);
  vibrate(safe ? [60, 60, 60, 60, 220] : 600);
  const best = safe ? keepBest(elapsedS) : undefined;
  ctx.events.push('drill-end', { safe, elapsedS: Math.round(elapsedS * 10) / 10, dangerS: danger });
  void guide?.show({
    tone: safe ? 'win' : 'fail',
    kicker: t(safe ? 'app.result.safe.label' : 'app.result.late.label'),
    title: t(safe ? 'app.result.safe.title' : 'app.result.late.title'),
    lead: t(safe ? 'app.result.safe.body' : 'app.result.late.body'),
    ...(safe ? { slides: [{ art: ART.family }] } : {}),
    stats: [
      ...(safe ? [{ label: t('app.result.time.label'), value: formatTime(elapsedS) }] : []),
      { label: t('app.result.danger.label'), value: `${danger} s` },
      ...(best !== undefined
        ? [{ label: t('app.result.best.label'), value: formatTime(best) }]
        : []),
    ],
    buttons: [
      {
        label: t('app.result.again.label'),
        primary: true,
        onPress: () => {
          backToReady(ctx, true);
          ctx.ui.notice('app.ready.back.toast', {}, 5000);
        },
      },
      { label: t('app.drill.menu.label'), onPress: () => toMenu(ctx) },
    ],
  });
}

/** Ends a drill (zombies go) and returns to the ready step. */
function backToReady(ctx: ARAppContext, open: boolean): void {
  stopTracking();
  if (run) for (const id of run.crowdIds) crowds.get(id)?.remove();
  run = undefined;
  guide?.shaking(false);
  vibrate(0);
  ctx.ui.menu.close(DRILL_LEVEL);
  phase = 'setup';
  step = READY;
  drawMarks(ctx);
  if (open) openStep(ctx);
}

await createARApp({
  manifest: {
    version: 1,
    id: 'z-day-drill',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes', 'light', 'depth'] },
    fallback: 'preview',
    placement: { surface: 'horizontal', footprintM: [0.7, 0.7] },
    orientation: 'portrait',
    links: [{ label: 'app.drill.menu.label', href: './index.html', icon: '☰' }],
  },
  strings: { en, es },
  theme: { accent: '#e8503a', accent2: '#f39a80' },
  modules: [marks, crowds],
  build(ctx) {
    ctx.scene.add(zone.root, route.root, signs.root);
    guide = createGuide(ctx.overlay, (open) => {
      // A card owns the screen: taps close it and place nothing.
      ctx.setCapture('zd-guide', open);
      if (open) ctx.setAiming(AIM, false);
    });
    marks.onChange(() => drawMarks(ctx));
    zombie = loadZombie().catch((e: unknown) => {
      ctx.events.push('zombie-failed', { reason: String(e) });
      return undefined;
    });
    // Brings the current step or the drill back if its bar was closed.
    ctx.ui.button({
      id: 'zd-open',
      icon: '📋',
      label: 'app.open.label',
      help: 'app.open.hint',
      hidden: () => phase === 'countdown' || phase === 'done',
      onPress: () => {
        if (phase === 'setup') openStep(ctx);
        else openDrillLevel(ctx);
      },
    });
  },
  onPlace(ctx) {
    if (phase !== 'setup') return;
    if (!guided.has(0)) goStep(ctx, 0, true);
    else openStep(ctx);
  },
  onFrame(ctx, frame) {
    const timeS = frame.timeMs / 1000;
    zone.update(timeS, phase === 'evacuate');
    signs.update(timeS);
    route.update(
      timeS,
      phase === 'evacuate',
      run?.next ?? 0,
      run ? (route.along()[run.next] ?? 0) : 0,
    );
    if ((phase !== 'shaking' && phase !== 'evacuate') || !run) return;
    // Without tracking the position means nothing: the clock waits (FN-036, 24 s lost).
    if (frame.tracking === 'lost' || frame.tracking === 'initializing') {
      run.startedMs += frame.deltaMs;
      return;
    }
    const elapsedS = (performance.now() - run.startedMs) / 1000;
    const dtS = frame.deltaMs / 1000;
    const me = here(ctx);
    const inDanger = run.dangers.some((d) => dist(me, d) < DRILL.dangerM);
    if (inDanger) run.dangerS += dtS;
    if (inDanger && !run.inDanger) vibrate(120);
    run.inDanger = inDanger;
    if (phase === 'shaking') {
      const holding = run.safes.length === 0 || nearest(me, run.safes) < DRILL.safeM;
      if (holding && !run.holding && run.safes.length > 0)
        guide?.flash(ctx.i18n.t('app.drill.cover.title'), 'safe', 1800);
      run.holding = holding;
      if (holding) run.heldS += dtS;
      if (frame.timeMs - run.lastBuzzMs > 1400) {
        run.lastBuzzMs = frame.timeMs;
        vibrate([250, 80, 250, 80, 250]);
      }
      if (run.heldS >= DRILL.holdS) evacuate(ctx);
    } else {
      // An escape point counts when you pass near it, or near a later one.
      for (let k = run.targets.length - 2; k >= run.next; k--) {
        const p = run.targets[k];
        if (p && dist(me, xz(p)) < DRILL.routeM) {
          run.next = k + 1;
          vibrate(30);
          break;
        }
      }
      const z = run.targets[run.targets.length - 1];
      if (z && dist(me, xz(z)) < DRILL.zoneM) {
        finish(ctx, true, elapsedS);
        return;
      }
    }
    if (elapsedS >= run.allowedS) {
      finish(ctx, false, elapsedS);
      return;
    }
    // The legend (time left, what to do) four times a second.
    if (frame.timeMs - lastLineMs > 250) {
      lastLineMs = frame.timeMs;
      ctx.ui.menu.refreshLine();
    }
  },
  onReset(ctx) {
    // Looking for the floor again: the drill stops; the step comes back once placed.
    if (phase !== 'setup') backToReady(ctx, false);
    guide?.close();
    ctx.setAiming(AIM, false);
    ctx.ui.menu.close(STEP_LEVEL);
    ctx.ui.menu.close(READY_LEVEL);
  },
  onExit() {
    if (run) for (const id of run.crowdIds) crowds.get(id)?.remove();
    run = undefined;
    phase = 'setup';
    step = 0;
    guide?.close();
    guide?.shaking(false);
  },
});
