/**
 * Plaque Attack in AR: a giant mouth on a table, in one of three modes (`?mode=`).
 * - brush: a 3D brush and glowing arrows show modified Bass or Fones, step by step.
 * - game: purple plaque blobs with eyes sit at the gum line; hold the centre circle on
 *   one and it is brushed away, with sparkles. 60 s to clear them all.
 * - teeth: point at a tooth to see its name, its FDI number and its job.
 * Each mode opens with a guide card over the scene (ADR-031).
 */
import { createARApp, type ARAppContext } from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import './guide.css';
import {
  CanvasTexture,
  CircleGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  SRGBColorSpace,
  Vector3,
  type Object3D,
} from 'three';
import { ART, type ArtId } from './art.ts';
import {
  arrowAlong,
  arrowFor,
  brushAt,
  createBrush,
  poseBrush,
  TECHNIQUES,
  type Arrow,
  type Technique,
} from './brush.ts';
import { createGuide, type Card, type Guide } from './guide.ts';
import { pinLanguageInUrl } from './i18n.ts';
import en from './locales/en.json';
import es from './locales/es.json';
import { createMouth, TYPE_COLOURS, type Tooth, type ToothType } from './mouth.ts';
import { animateBlob, createBlobs, createSparkles, PLAQUE, type Blob } from './plaque.ts';
import { formatTime, GAME, keepBest } from './score.ts';

pinLanguageInUrl();

type Mode = 'brush' | 'game' | 'teeth';
const MODES: readonly Mode[] = ['brush', 'game', 'teeth'];
const asked = new URLSearchParams(location.search).get('mode');
const MODE: Mode = MODES.find((m) => m === asked) ?? 'brush';
const LEVEL = `pa-${MODE}`;
/** The mouth floats this high over the surface it was placed on. */
const LIFT_M = 0.17;

const mouth = createMouth();
const brush = createBrush();
const sparkles = createSparkles();
let guide: Guide | undefined;
/** The mode's card was shown and closed. */
let running = false;
let lastLineMs = 0;
const ray = new Raycaster();
const origin = new Vector3();
const dir = new Vector3();
const overlayEls: { aim?: HTMLElement; label?: HTMLElement; key?: HTMLElement } = {};

const vibrate = (pattern: number | number[]): void => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // no vibration here
  }
};
const toMenu = (ctx: ARAppContext): void => {
  location.href = `./index.html?lang=${ctx.i18n.lang}`;
};

/** A soft shadow under the mouth, so it sits on the table. */
function shadow(): Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const m = new Mesh(
    new CircleGeometry(0.34, 48),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.003;
  return m;
}

/** What the centre of the screen points at, among `targets`. */
function aimAt(ctx: ARAppContext, targets: readonly Object3D[]): Object3D | undefined {
  ctx.camera.getWorldPosition(origin);
  ctx.camera.getWorldDirection(dir);
  ray.set(origin, dir);
  return ray.intersectObjects([...targets], false)[0]?.object;
}

function card(ctx: ARAppContext): Card {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const slides = (ids: readonly ArtId[]): { art: string; caption: string }[] =>
    ids.map((id) => ({ art: ART[id], caption: t(`app.art.${id}.title`) }));
  const tone = MODE === 'game' ? 'game' : MODE === 'teeth' ? 'teeth' : 'brush';
  const ids: Record<Mode, readonly ArtId[]> = {
    brush: ['bass', 'scrub', 'fones', 'clock'],
    game: ['plaque', 'aim', 'sparkle'],
    teeth: ['incisor', 'canine', 'premolar', 'molar'],
  };
  return {
    tone,
    kicker: t(`app.${MODE}.card.label`),
    title: t(`app.${MODE}.card.title`),
    lead: t(`app.${MODE}.card.body`),
    slides: slides(ids[MODE]),
    tap: t('app.guide.tap.body'),
  };
}

// Learn to brush

let technique: Technique = 'bass';
let stepIndex = 0;
let stepStartS = 0;
let arrow: Arrow | undefined;
let nowS = 0;

const steps = () => TECHNIQUES[technique];

function showStep(ctx: ARAppContext): void {
  const s = steps()[stepIndex];
  if (!s) return;
  mouth.setOpen(s.open);
  mouth.jaw(s.jaw).add(brush);
  brush.visible = true;
  arrow?.group.removeFromParent();
  arrow = arrowFor(mouth, s);
  if (arrow) mouth.jaw(s.jaw).add(arrow.group);
  stepStartS = nowS;
  ctx.events.push('brush-step', { technique, step: stepIndex + 1 });
  ctx.ui.menu.refresh();
}

function openBrush(ctx: ARAppContext): void {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const other = (): Technique => (technique === 'bass' ? 'fones' : 'bass');
  ctx.ui.menu.open({
    id: LEVEL,
    noBack: true,
    title: () =>
      t('app.brush.level.title', {
        name: t(`app.brush.${technique}.label`),
        n: stepIndex + 1,
        total: steps().length,
      }),
    legend: () => t(steps()[stepIndex]?.legend ?? ''),
    items: () => [
      {
        type: 'button',
        icon: '←',
        label: 'app.step.back.label',
        disabled: () => stepIndex === 0,
        onPress: () => {
          stepIndex = Math.max(0, stepIndex - 1);
          showStep(ctx);
        },
      },
      {
        type: 'button',
        icon: '→',
        label: () =>
          t(stepIndex === steps().length - 1 ? 'app.step.again.label' : 'app.step.next.label'),
        onPress: () => {
          stepIndex = (stepIndex + 1) % steps().length;
          showStep(ctx);
        },
      },
      {
        type: 'button',
        icon: '⇄',
        label: () => t(`app.brush.${other()}.label`),
        onPress: () => {
          technique = other();
          stepIndex = 0;
          showStep(ctx);
        },
      },
      { type: 'button', icon: '☰', label: 'app.menu.label', onPress: () => toMenu(ctx) },
    ],
  });
}

// The game

interface Game {
  elapsedS: number;
  cleaned: number;
  aimed: Blob | undefined;
  arrow: Arrow | undefined;
  over: boolean;
  untrack: () => void;
}
let blobs: Blob[] = [];
let game: Game | undefined;

function clearBlobs(): void {
  for (const b of blobs) b.group.removeFromParent();
  blobs = [];
}

function startGame(ctx: ARAppContext): void {
  game?.untrack();
  game?.arrow?.group.removeFromParent();
  clearBlobs();
  blobs = createBlobs(mouth);
  mouth.setOpen(0.75);
  brush.visible = false;
  const nearest = (): Vector3 | undefined => {
    ctx.camera.getWorldPosition(origin);
    let best: Vector3 | undefined;
    let bestD = Infinity;
    for (const b of blobs) {
      if (b.health <= 0) continue;
      const p = b.group.getWorldPosition(new Vector3());
      const d = p.distanceTo(origin);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  };
  game = {
    elapsedS: 0,
    cleaned: 0,
    aimed: undefined,
    arrow: undefined,
    over: false,
    untrack: ctx.ui.edge.track('pa-blob', {
      label: 'app.game.blob.label',
      icon: '🦠',
      position: () => (game && !game.over ? nearest() : undefined),
    }),
  };
  if (overlayEls.aim) overlayEls.aim.hidden = false;
  guide?.flash(ctx.i18n.t('app.game.go.title'), 'game', 1300);
  ctx.events.push('game-start', { blobs: blobs.length });
  openGame(ctx);
}

function openGame(ctx: ARAppContext): void {
  const t = ctx.i18n.t.bind(ctx.i18n);
  ctx.ui.menu.open({
    id: LEVEL,
    noBack: true,
    title: 'app.game.level.title',
    legend: () => {
      if (!game) return '';
      const time = formatTime(GAME.lengthS - game.elapsedS);
      const left = blobs.filter((b) => b.health > 0).length;
      return game.aimed
        ? t('app.game.brushing.legend', { time })
        : t('app.game.legend', { time, n: left });
    },
    items: [
      {
        type: 'button',
        icon: '↻',
        label: 'app.result.again.label',
        onPress: () => startGame(ctx),
      },
      { type: 'button', icon: '☰', label: 'app.menu.label', onPress: () => toMenu(ctx) },
    ],
  });
}

function endGame(ctx: ARAppContext, won: boolean): void {
  if (!game || game.over) return;
  const g = game;
  g.over = true;
  g.untrack();
  g.arrow?.group.removeFromParent();
  g.arrow = undefined;
  brush.visible = false;
  if (overlayEls.aim) overlayEls.aim.hidden = true;
  ctx.ui.menu.close(LEVEL);
  vibrate(won ? [60, 60, 60, 60, 200] : 400);
  const best = won ? keepBest(g.elapsedS) : undefined;
  ctx.events.push('game-end', { won, cleaned: g.cleaned, elapsedS: Math.round(g.elapsedS) });
  const t = ctx.i18n.t.bind(ctx.i18n);
  void guide?.show({
    tone: won ? 'win' : 'fail',
    kicker: t(won ? 'app.result.win.label' : 'app.result.lose.label'),
    title: t(won ? 'app.result.win.title' : 'app.result.lose.title'),
    lead: t(won ? 'app.result.win.body' : 'app.result.lose.body'),
    slides: [{ art: won ? ART.sparkle : ART.plaque }],
    stats: [
      { label: t('app.result.cleaned.label'), value: `${g.cleaned}/${blobs.length}` },
      ...(won ? [{ label: t('app.result.time.label'), value: formatTime(g.elapsedS) }] : []),
      ...(best !== undefined
        ? [{ label: t('app.result.best.label'), value: formatTime(best) }]
        : []),
    ],
    buttons: [
      { label: t('app.result.again.label'), primary: true, onPress: () => startGame(ctx) },
      { label: t('app.menu.label'), onPress: () => toMenu(ctx) },
    ],
  });
}

function gameFrame(ctx: ARAppContext, dtS: number, tracking: boolean): void {
  if (!game || game.over) return;
  const g = game;
  const alive = blobs.filter((b) => b.health > 0);
  const hit = aimAt(ctx, [...alive.map((b) => b.body), ...mouth.teeth.map((x) => x.mesh)]);
  const index = hit?.userData.blob as number | undefined;
  const aimed = index === undefined ? undefined : blobs[index];
  if (aimed !== g.aimed) {
    g.arrow?.group.removeFromParent();
    g.arrow = undefined;
    if (aimed) {
      // The right stroke for this spot: away from the gum, towards the biting edge.
      const a = mouth.frame(aimed.jaw, aimed.side, aimed.index, aimed.surface, 0.05);
      const b = mouth.frame(aimed.jaw, aimed.side, aimed.index, aimed.surface, 0.6);
      const c = mouth.frame(aimed.jaw, aimed.side, aimed.index, aimed.surface, 1.1);
      if (aimed.surface !== 'top') {
        g.arrow = arrowAlong(
          [a, b, c].map((f) => f.position.clone().addScaledVector(f.normal, 9)),
          false,
        );
        mouth.jaw(aimed.jaw).add(g.arrow.group);
      }
      mouth.jaw(aimed.jaw).add(brush);
    }
    g.aimed = aimed;
    overlayEls.aim?.toggleAttribute('data-on', aimed !== undefined);
  }
  brush.visible = aimed !== undefined;
  if (aimed) {
    const f = aimed.frame;
    const at = f.position
      .clone()
      .addScaledVector(f.normal, 2.5)
      .addScaledVector(f.forward, 1.6 * Math.sin(nowS * Math.PI * 2 * 4));
    poseBrush(brush, at, f.normal, f.up, f.forward, aimed.surface === 'top' ? 0 : 45);
    aimed.health -= dtS / GAME.scrubS;
    if (Math.round(nowS * 10) % 3 === 0) vibrate(8);
    if (aimed.health <= 0) {
      sparkles.burst(aimed.group.getWorldPosition(new Vector3()), '#3fd8c2');
      vibrate(40);
      g.cleaned += 1;
      const left = blobs.filter((b) => b.health > 0).length;
      ctx.ui.notice('app.game.clean.toast', { n: left }, 1400);
      if (left === 0) {
        animateBlob(aimed, nowS, false);
        endGame(ctx, true);
        return;
      }
    }
  }
  for (const b of blobs) animateBlob(b, nowS, b === aimed);
  // The clock waits while tracking is lost: aiming means nothing then.
  if (tracking) g.elapsedS += dtS;
  if (g.elapsedS >= GAME.lengthS) endGame(ctx, false);
}

// Meet your teeth

let aimedTooth: Tooth | undefined;
let byType = false;

function paintTeeth(): void {
  for (const tooth of mouth.teeth) {
    const c = new Color('#f6f1e6');
    if (byType) c.lerp(new Color(TYPE_COLOURS[tooth.type]), 0.6);
    tooth.material.color.copy(c);
    tooth.material.emissive.set(
      tooth === aimedTooth ? new Color(TYPE_COLOURS[tooth.type]).multiplyScalar(0.45) : 0x000000,
    );
  }
  if (overlayEls.key) overlayEls.key.hidden = !byType;
}

function openTeeth(ctx: ARAppContext): void {
  if (overlayEls.aim) overlayEls.aim.hidden = false;
  mouth.setOpen(0.85);
  ctx.ui.menu.open({
    id: LEVEL,
    noBack: true,
    title: 'app.teeth.level.title',
    legend: () =>
      ctx.i18n.t(aimedTooth ? `app.teeth.${aimedTooth.type}.legend` : 'app.teeth.aim.legend'),
    items: [
      {
        type: 'toggle',
        label: 'app.teeth.colour.label',
        checked: () => byType,
        onToggle: (next) => {
          byType = next;
          paintTeeth();
        },
      },
      { type: 'button', icon: '☰', label: 'app.menu.label', onPress: () => toMenu(ctx) },
    ],
  });
}

function teethFrame(ctx: ARAppContext): void {
  const hit = aimAt(
    ctx,
    mouth.teeth.map((x) => x.mesh),
  );
  const tooth = (hit?.userData as { tooth?: Tooth } | undefined)?.tooth;
  if (tooth === aimedTooth) return;
  aimedTooth = tooth;
  paintTeeth();
  overlayEls.aim?.toggleAttribute('data-on', tooth !== undefined);
  const label = overlayEls.label;
  if (label) {
    label.hidden = !tooth;
    if (tooth) {
      const t = ctx.i18n.t.bind(ctx.i18n);
      const name = t('app.tooth.name.title', {
        jaw: t(`app.jaw.${tooth.jaw}.label`),
        side: t(`app.side.${tooth.side}.label`),
        kind: t(`app.tooth.${tooth.key}.label`),
      });
      label.replaceChildren(name);
      const small = document.createElement('small');
      small.textContent = t('app.tooth.fdi.label', { n: tooth.fdi });
      label.append(small);
      label.style.setProperty('--pa-label', TYPE_COLOURS[tooth.type]);
      vibrate(10);
    }
  }
  ctx.ui.menu.refreshLine();
}

// The app

function openMode(ctx: ARAppContext): void {
  if (MODE === 'brush') {
    openBrush(ctx);
    showStep(ctx);
  } else if (MODE === 'game') {
    if (!game || game.over) startGame(ctx);
    else openGame(ctx);
  } else openTeeth(ctx);
}

function overlay(ctx: ARAppContext): void {
  const aim = document.createElement('div');
  aim.className = 'pa-aim';
  aim.dataset.tone = MODE === 'teeth' ? 'teeth' : 'game';
  aim.hidden = true;
  const label = document.createElement('div');
  label.className = 'pa-label';
  label.hidden = true;
  const key = document.createElement('div');
  key.className = 'pa-key';
  key.hidden = true;
  for (const type of ['incisor', 'canine', 'premolar', 'molar'] as const satisfies ToothType[]) {
    const s = document.createElement('span');
    s.style.setProperty('--c', TYPE_COLOURS[type]);
    s.textContent = ctx.i18n.t(`app.type.${type}.label`);
    key.append(s);
  }
  ctx.overlay.append(aim, label, key);
  Object.assign(overlayEls, { aim, label, key });
}

await createARApp({
  manifest: {
    version: 1,
    id: 'plaque-attack',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes', 'light', 'depth'] },
    fallback: 'preview',
    placement: { surface: 'horizontal', footprintM: [0.7, 0.6] },
    orientation: 'portrait',
    links: [{ label: 'app.menu.label', href: './index.html', icon: '☰' }],
  },
  strings: { en, es },
  theme: { accent: '#3fd8c2', accent2: PLAQUE },
  build(ctx) {
    mouth.root.position.y = LIFT_M;
    ctx.content.add(shadow(), mouth.root);
    ctx.scene.add(sparkles.points);
    brush.visible = false;
    overlay(ctx);
    guide = createGuide(ctx.overlay, (open) => ctx.setCapture('pa-guide', open));
    if (MODE === 'brush')
      ctx.ui.edge.track('pa-brush', {
        label: 'app.edge.brush.label',
        icon: '🪥',
        position: () => (brush.visible ? brush.getWorldPosition(new Vector3()) : undefined),
      });
    // Brings the mode's bar back if it was closed.
    ctx.ui.button({
      id: 'pa-open',
      icon: '▶',
      label: 'app.open.label',
      help: 'app.open.hint',
      hidden: () => !running || (guide?.isOpen() ?? false),
      onPress: () => openMode(ctx),
    });
  },
  onPlace(ctx) {
    if (running) {
      openMode(ctx);
      return;
    }
    void guide?.show(card(ctx)).then(() => {
      running = true;
      if (ctx.placed()) openMode(ctx);
    });
  },
  onFrame(ctx, frame) {
    const dtS = frame.deltaMs / 1000;
    nowS = frame.timeMs / 1000;
    mouth.update(dtS);
    sparkles.update(dtS);
    if (!running) return;
    if (MODE === 'brush') {
      const s = steps()[stepIndex];
      if (s) brushAt(mouth, s, nowS - stepStartS, brush);
      arrow?.update(nowS);
    } else if (MODE === 'game') {
      gameFrame(ctx, dtS, frame.tracking === 'tracking' || frame.tracking === 'limited');
      game?.arrow?.update(nowS);
    } else teethFrame(ctx);
    if (frame.timeMs - lastLineMs > 250 && MODE === 'game') {
      lastLineMs = frame.timeMs;
      ctx.ui.menu.refreshLine();
    }
  },
  onReset(ctx) {
    ctx.ui.menu.close(LEVEL);
    if (overlayEls.aim) overlayEls.aim.hidden = true;
    if (overlayEls.label) overlayEls.label.hidden = true;
  },
  onExit() {
    guide?.close();
    game?.untrack();
    game = undefined;
    clearBlobs();
    running = false;
  },
});
