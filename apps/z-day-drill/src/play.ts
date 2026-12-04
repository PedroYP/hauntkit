/**
 * Z-Day Drill in AR. The person places the start point on the floor, marks the dangers
 * (windows, shelves, tall furniture) and the exits with the kit's marks, then starts the
 * drill: the phone shakes, zombies rise at every danger, and the person walks to an exit
 * before time runs out, away from them. The result says how long it took and how long
 * they stood in a danger zone.
 */
import {
  createARApp,
  createCrowdModule,
  createMarksModule,
  type ARAppContext,
  type Mark,
} from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import en from './locales/en.json';
import es from './locales/es.json';
import { DRILL, formatTime, keepBest, timeAllowedS } from './score.ts';
import { loadZombie, type Zombie } from './zombie.ts';

const marks = createMarksModule({
  kinds: [
    { id: 'danger', label: 'app.mark.danger.label', icon: '⚠', colour: '#e8503a' },
    { id: 'exit', label: 'app.mark.exit.label', icon: '🚪', colour: '#3ccf7a' },
  ],
  // Dangers are often on walls (a window, a shelf).
  surface: 'any',
});
const crowds = createCrowdModule();

/** The start point: a ring on the floor where the drill begins. */
const pad = new Mesh(
  new RingGeometry(0.28, 0.34, 48),
  new MeshBasicMaterial({ color: 0xe8503a, transparent: true, opacity: 0.85 }),
);
pad.rotation.x = -Math.PI / 2;
pad.position.y = 0.005;
pad.name = 'zd-pad';

type Phase = 'setup' | 'countdown' | 'running' | 'done';
interface Run {
  startedMs: number;
  allowedS: number;
  dangerS: number;
  inDanger: boolean;
  dangers: { x: number; z: number }[];
  exits: { x: number; z: number }[];
  untrack: (() => void)[];
  crowdIds: string[];
}

let zombie: Promise<Zombie | undefined> | undefined;
let phase: Phase = 'setup';
let run: Run | undefined;
let lastLineMs = 0;
const cam = new Vector3();
const DRILL_LEVEL = 'zd-drill';
const RESULT_LEVEL = 'zd-result';

const flat = (m: Mark): { x: number; z: number } => {
  const [x, , z] = marks.worldOf(m);
  return { x, z };
};
const nearest = (p: { x: number; z: number }, list: readonly { x: number; z: number }[]): number =>
  list.reduce((d, q) => Math.min(d, Math.hypot(q.x - p.x, q.z - p.z)), Infinity);
const vibrate = (pattern: number | number[]): void => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // no vibration on this device
  }
};

function endRun(ctx: ARAppContext, keepZombies: boolean): void {
  if (!run) return;
  for (const u of run.untrack) u();
  if (!keepZombies) for (const id of run.crowdIds) crowds.get(id)?.remove();
  ctx.ui.menu.close(DRILL_LEVEL);
  if (!keepZombies) run = undefined;
}

function finish(ctx: ARAppContext, safe: boolean, elapsedS: number): void {
  if (!run) return;
  phase = 'done';
  const danger = Math.round(run.dangerS);
  endRun(ctx, true);
  vibrate(safe ? [60, 60, 60] : 500);
  const best = safe ? keepBest(elapsedS) : undefined;
  ctx.events.push('drill-end', { safe, elapsedS: Math.round(elapsedS * 10) / 10, dangerS: danger });
  ctx.ui.menu.open({
    id: RESULT_LEVEL,
    title: safe ? 'app.result.safe.title' : 'app.result.late.title',
    legend: () =>
      safe
        ? ctx.i18n.t('app.result.safe.legend', {
            time: formatTime(elapsedS),
            danger,
            best: formatTime(best ?? elapsedS),
          })
        : ctx.i18n.t('app.result.late.legend', { danger }),
    items: [
      {
        type: 'button',
        icon: '↻',
        label: 'app.result.again.label',
        onPress: () => {
          ctx.ui.menu.close(RESULT_LEVEL);
          startDrill(ctx);
        },
      },
      {
        type: 'button',
        icon: '☰',
        label: 'app.drill.menu.label',
        onPress: () => {
          location.href = `./index.html?lang=${ctx.i18n.lang}`;
        },
      },
    ],
    onClose: () => {
      if (phase === 'done') {
        endRun(ctx, false);
        for (const id of crowds.list().map((c) => c.id)) crowds.get(id)?.remove();
        phase = 'setup';
      }
    },
  });
}

function startDrill(ctx: ARAppContext): void {
  if (phase === 'countdown' || phase === 'running') return;
  const list = marks.list();
  const dangers = list.filter((m) => m.kind === 'danger').map((m) => flat(m));
  const exits = list.filter((m) => m.kind === 'exit').map((m) => flat(m));
  if (dangers.length === 0 || exits.length === 0) {
    ctx.ui.notice('app.drill.need.toast');
    return;
  }
  for (const c of crowds.list()) c.remove();
  phase = 'countdown';
  let n = 3;
  const tick = (): void => {
    if (phase !== 'countdown') return;
    if (n > 0) {
      ctx.ui.notice('app.drill.count.toast', { n }, 900);
      vibrate(40);
      n -= 1;
      setTimeout(tick, 1000);
      return;
    }
    void quake(ctx, dangers, exits);
  };
  tick();
}

async function quake(
  ctx: ARAppContext,
  dangers: { x: number; z: number }[],
  exits: { x: number; z: number }[],
): Promise<void> {
  ctx.camera.getWorldPosition(cam);
  const me = { x: cam.x, z: cam.z };
  const z = await zombie;
  const crowdIds: string[] = [];
  if (z) {
    dangers.forEach((d, i) => {
      // A danger on a wall: the zombies stand on the floor in front of it, towards you.
      const len = Math.hypot(me.x - d.x, me.z - d.z) || 1;
      const step = Math.min(0.6, len / 2);
      const at = { x: d.x + ((me.x - d.x) / len) * step, z: d.z + ((me.z - d.z) / len) * step };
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
          facing: [me.x - at.x, me.z - at.z],
          scaleJitter: 0.08,
          seed: 17 + i,
        },
        motion: { kind: 'vat', clip: z.clip },
      });
      crowdIds.push(id);
    });
  }
  const untrack = exits.map((e, i) =>
    ctx.ui.edge.track(`zd-exit-${i}`, {
      label: 'app.mark.exit.label',
      position: () => new Vector3(e.x, ctx.floorY() ?? cam.y - 1.4, e.z),
    }),
  );
  run = {
    startedMs: performance.now(),
    allowedS: timeAllowedS(nearest(me, exits)),
    dangerS: 0,
    inDanger: false,
    dangers,
    exits,
    untrack,
    crowdIds,
  };
  phase = 'running';
  vibrate([400, 120, 300, 120, 600]);
  ctx.events.push('drill-start', {
    dangers: dangers.length,
    exits: exits.length,
    allowedS: run.allowedS,
  });
  ctx.ui.notice('app.drill.quake.toast', {}, 2500);
  ctx.ui.menu.open({
    id: DRILL_LEVEL,
    title: 'app.drill.title',
    noBack: true,
    legend: () => {
      if (!run) return '';
      const left = Math.max(0, run.allowedS - (performance.now() - run.startedMs) / 1000);
      ctx.camera.getWorldPosition(cam);
      const m = nearest({ x: cam.x, z: cam.z }, run.exits);
      return run.inDanger
        ? ctx.i18n.t('app.drill.danger.legend', { time: formatTime(left) })
        : ctx.i18n.t('app.drill.run.legend', { time: formatTime(left), m: m.toFixed(1) });
    },
    items: [
      {
        type: 'button',
        icon: '■',
        label: 'app.drill.stop.label',
        onPress: () => {
          phase = 'setup';
          endRun(ctx, false);
        },
      },
    ],
  });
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
    ctx.content.add(pad);
    zombie = loadZombie().catch((e: unknown) => {
      ctx.events.push('zombie-failed', { reason: String(e) });
      return undefined;
    });
    ctx.ui.button({
      id: 'zd-drill',
      icon: '⚡',
      label: 'app.drill.start.label',
      help: 'app.drill.start.hint',
      onPress: () => startDrill(ctx),
    });
  },
  onPlace(ctx) {
    if (phase === 'setup') ctx.ui.notice('app.setup.toast', {}, 6000);
  },
  onFrame(ctx, frame) {
    if (phase !== 'running' || !run) return;
    const elapsedS = (performance.now() - run.startedMs) / 1000;
    ctx.camera.getWorldPosition(cam);
    const me = { x: cam.x, z: cam.z };
    const inDanger = nearest(me, run.dangers) < DRILL.dangerM;
    if (inDanger) run.dangerS += frame.deltaMs / 1000;
    if (inDanger && !run.inDanger) vibrate(120);
    run.inDanger = inDanger;
    if (nearest(me, run.exits) < DRILL.exitM) {
      finish(ctx, true, elapsedS);
      return;
    }
    if (elapsedS >= run.allowedS) {
      finish(ctx, false, elapsedS);
      return;
    }
    // The legend (time left, nearest exit) four times a second.
    if (frame.timeMs - lastLineMs > 250) {
      lastLineMs = frame.timeMs;
      ctx.ui.menu.refreshLine();
    }
  },
  onReset() {
    phase = 'setup';
  },
});
