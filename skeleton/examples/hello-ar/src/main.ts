/**
 * hello-ar: the smallest HauntKit app. A 10 cm cube whose faces are labelled
 * (+Z is "FRONT", facing the user) so scale and orientation can be checked,
 * plus a settings level that exercises every kind of bar item. Settings › Model
 * swaps the cube for a ghost loaded from its asset.json (T10, ADR-024). Settings ›
 * Crowd puts ghosts around it: a floating ring (vertex animation texture) or a swaying
 * group (shader sway), within the quality tier's budget (T11, ADR-027).
 */
import { creditLine, loadAsset, loadVat, type LoadedAsset, type VatClip } from '@hauntkit/assets';
import { drawingMesh, drawingMotion, type DrawingModel } from '@hauntkit/drawing';
import {
  createARApp,
  createCrowdModule,
  createDepthModule,
  createMarksModule,
  createSpacesModule,
  type SettingItem,
} from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import en from './locales/en.json';
import es from './locales/es.json';
import { loadDrawing, modelOf } from './drawing-store.ts';

const CUBE_SIZE_M = 0.1;
const COLOURS: Record<string, string> = { orange: '#ff7a1a', blue: '#82b1ff', green: '#69f0ae' };

function faceTexture(label: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 10;
    g.strokeRect(5, 5, 246, 246);
    g.fillStyle = '#111';
    g.font = 'bold 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 128, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function labelledCube(): { mesh: Mesh; setFrontColour: (hex: string) => void } {
  // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z
  const faces: [string, string][] = [
    ['+X', '#ff8a80'],
    ['-X', '#ffd180'],
    ['TOP', '#b9f6ca'],
    ['-Y', '#cfd8dc'],
    ['FRONT', COLOURS.orange ?? '#ff7a1a'],
    ['BACK', '#82b1ff'],
  ];
  const materials = faces.map(
    ([label, color]) =>
      new MeshStandardMaterial({ map: faceTexture(label, color), roughness: 0.6 }),
  );
  const mesh = new Mesh(new BoxGeometry(CUBE_SIZE_M, CUBE_SIZE_M, CUBE_SIZE_M), materials);
  mesh.name = 'hello-cube';
  return {
    mesh,
    setFrontColour(hex) {
      const front = materials[4];
      if (!front) return;
      front.map?.dispose();
      front.map = faceTexture('FRONT', hex);
      front.needsUpdate = true;
    },
  };
}

const cube = labelledCube();
const ORIENTATIONS = ['portrait', 'landscape', 'any'] as const;
const orientationParam = new URLSearchParams(location.search).get('orientation');
const ORIENTATION = ORIENTATIONS.find((o) => o === orientationParam) ?? 'portrait';
const MODELS = ['cube', 'ghost', 'drawing'] as const;
const CROWDS = ['none', 'ring', 'cluster'] as const;
type CrowdId = (typeof CROWDS)[number];
const crowdParam = new URLSearchParams(location.search).get('crowd');
type ModelId = (typeof MODELS)[number];
const GHOST_URL = './models/ghost/asset.json';
const settings: {
  spin: boolean;
  size: number;
  colour: string;
  model: ModelId;
  crowd: CrowdId;
} = {
  spin: false,
  size: 1,
  colour: 'orange',
  // `?model=ghost` starts with the ghost (5.2); `?model=drawing` with the person's drawing (T12).
  model: MODELS.find((m) => m === new URLSearchParams(location.search).get('model')) ?? 'cube',
  // `?crowd=ring` or `?crowd=cluster` starts with ghosts around the model (T11).
  crowd: CROWDS.find((c) => c === crowdParam) ?? 'none',
};
/** What is placed: the cube or the ghost, both resting on their base at the group's origin. */
const model = new Group();
model.name = 'hello-model';
model.add(cube.mesh);
cube.mesh.position.y = CUBE_SIZE_M / 2; // pivot at the base: it rests on the surface
let ghost: LoadedAsset | undefined;
/** The person's drawing, rebuilt from the photo the drawing page kept (T12). */
const storedDrawing = loadDrawing();
let drawing: { model: DrawingModel; object: Mesh } | undefined;
let lastLevel = -1;
const levelAt = new Vector3();
// Real things in front hide the cube when the phone gives depth (T08); without depth it does nothing.
// hello-ar demonstrates occlusion, so it keeps depth even at the low quality tier.
const depth = createDepthModule({ occlusion: true, lowTier: 'keep' });
// Marks with three kinds, kept in a space defined by two fixed points the person picks (T09).
const marks = createMarksModule({
  kinds: [
    { id: 'hazard', label: 'app.mark.hazard.label', icon: '⚠', colour: '#ff5252' },
    { id: 'exit', label: 'app.mark.exit.label', icon: '🚪', colour: '#69f0ae' },
    { id: 'note', label: 'app.mark.note.label', icon: '●', colour: '#82b1ff' },
  ],
});
// The kit's default points ask for any fixed detail: hello-ar runs in any room.
const space = createSpacesModule({ id: 'room', marks });
// Crowds of ghosts, kept within the quality tier's budget (T11).
const crowds = createCrowdModule();
const CROWD_ID = 'hello-crowd';
const applySize = (): void => {
  model.scale.setScalar(settings.size);
};
applySize();
/** The shown model's real height, for the size slider's label. */
const modelHeightM = (): number =>
  settings.model === 'ghost' && ghost
    ? ghost.manifest.sizeM.height
    : settings.model === 'drawing' && drawing
      ? drawing.model.sizeM.height
      : CUBE_SIZE_M;

await createARApp({
  manifest: {
    version: 1,
    id: 'hello-ar',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes', 'light', 'depth'] },
    fallback: 'preview',
    placement: { surface: 'horizontal', footprintM: [0.2, 0.2], far: true },
    // Portrait by default; `?orientation=landscape` or `?orientation=any` tries the others (UI-13).
    orientation: ORIENTATION,
    // The drawing page, before AR: photographing a drawing during AR would end the session.
    links: [{ label: 'app.drawing.open.label', href: './drawing.html', icon: '✏️' }],
  },
  strings: { en, es },
  modules: [depth, marks, space, crowds],
  build(ctx) {
    ctx.content.add(model);
    const show = (id: ModelId): void => {
      settings.model = id;
      model.clear();
      model.add(
        id === 'ghost' && ghost
          ? ghost.object
          : id === 'drawing' && drawing
            ? drawing.object
            : cube.mesh,
      );
    };
    // The drawing rebuilds in about a second; until then the cube stands in.
    const drawingStartMs = performance.now();
    const drawingLoad = storedDrawing
      ? modelOf(storedDrawing).then(
          (m) => {
            if (m.levels.length === 0) throw new Error(m.problems.join(', '));
            drawing = { model: m, object: drawingMesh(m, 0) };
            ctx.events.push('drawing-loaded', {
              triangles: m.levels.map((l) => l.triangles),
              heightM: m.sizeM.height,
              depthM: Math.round(m.sizeM.depth * 1000) / 1000,
              // Decoding the kept photo and building the model, on this device.
              ms: Math.round(performance.now() - drawingStartMs),
              problems: [...m.problems],
            });
            if (settings.model === 'drawing') show('drawing');
            return drawing;
          },
          (e: unknown) => {
            ctx.events.push('drawing-failed', { reason: String(e) });
            if (settings.model === 'drawing') {
              show('cube');
              ctx.ui.notice('app.model.drawingFailed.toast');
            }
            return undefined;
          },
        )
      : Promise.resolve(undefined);
    if (settings.model === 'drawing' && !storedDrawing) settings.model = 'cube';
    // The ghost loads in the background; its least detailed level is enough to show it.
    const startedMs = performance.now();
    const ghostLoad = loadAsset(GHOST_URL).then(
      (asset) => {
        ghost = asset;
        ctx.events.push('asset-loaded', {
          id: asset.manifest.id,
          firstMs: Math.round(performance.now() - startedMs),
        });
        void asset.ready.then((r) =>
          ctx.events.push('asset-ready', {
            id: asset.manifest.id,
            ok: r.ok,
            levels: asset.loaded(),
            ms: Math.round(performance.now() - startedMs),
            ...(r.ok ? {} : { reason: r.error.reason }),
          }),
        );
        if (settings.model === 'ghost') show('ghost');
        return asset;
      },
      (e: unknown) => {
        ctx.events.push('asset-failed', { url: GHOST_URL, reason: String(e) });
        if (settings.model === 'ghost') {
          show('cube');
          ctx.ui.notice('app.model.failed.toast');
        }
        return undefined;
      },
    );
    // Nothing in silence: choosing the ghost before it arrives says so, and so does a failure.
    const choose = (id: ModelId): void => {
      if (id === 'drawing') {
        settings.model = 'drawing';
        if (drawing) show('drawing');
        else void drawingLoad.then((d) => d && settings.model === 'drawing' && show('drawing'));
        void refreshCrowd();
        return;
      }
      if (id === 'cube' || ghost) {
        show(id);
        void refreshCrowd();
        return;
      }
      settings.model = 'ghost';
      ctx.ui.notice('app.model.loading.toast');
      void ghostLoad.then((asset) => {
        if (settings.model !== 'ghost') return;
        if (asset) {
          show('ghost');
          ctx.ui.notice('app.model.ready.toast');
        } else {
          show('cube');
          ctx.ui.notice('app.model.failed.toast');
        }
      });
    };
    // Crowds (T11): ghosts from the ghost's least detailed level, the level its float
    // loop was baked for. The ring plays that loop; the group sways in the shader.
    let floatClip: Promise<VatClip | undefined> | undefined;
    const clipFor = (asset: LoadedAsset): Promise<VatClip | undefined> => {
      floatClip ??= loadVat(asset, 'float').catch((e: unknown) => {
        ctx.events.push('asset-failed', { url: GHOST_URL, reason: String(e) });
        return undefined;
      });
      return floatClip;
    };
    /** `chosen`: the person picked it in the menu, so a wait is announced. */
    const showCrowd = async (id: CrowdId, chosen = true): Promise<void> => {
      settings.crowd = id;
      crowds.get(CROWD_ID)?.remove();
      if (id === 'none') return;
      // With the person's drawing shown, the crowd is made of it: zombies from a drawing.
      if (settings.model === 'drawing') {
        const d = await drawingLoad;
        if (settings.crowd !== id || !d) return;
        const source = drawingMesh(d.model, 1);
        crowds.add({
          id: CROWD_ID,
          source,
          ground: 'floor',
          formation:
            id === 'ring'
              ? {
                  kind: 'ring',
                  count: 12,
                  spacingM: Math.max(0.25, d.model.sizeM.width * 1.2),
                  facing: 'center',
                  seed: 7,
                }
              : {
                  kind: 'cluster',
                  count: 60,
                  spacingM: Math.max(0.22, d.model.sizeM.width * 1.1),
                  facing: 'random',
                  scaleJitter: 0.15,
                  seed: 11,
                },
          motion:
            id === 'ring'
              ? { kind: 'vat', clip: drawingMotion(d.model, 1, 'shamble') }
              : { kind: 'sway' },
        });
        return;
      }
      if (!ghost && chosen) ctx.ui.notice('app.crowd.loading.toast');
      const asset = await ghostLoad;
      const clip = asset ? await clipFor(asset) : undefined;
      const source = asset && clip ? asset.levelObject(clip.level) : undefined;
      if (settings.crowd !== id) return;
      if (!asset || !clip || !source) {
        settings.crowd = 'none';
        ctx.ui.notice('app.crowd.failed.toast');
        return;
      }
      crowds.add(
        id === 'ring'
          ? {
              id: CROWD_ID,
              source,
              // On the floor around the model, even when the model is on a table.
              ground: 'floor',
              formation: { kind: 'ring', count: 16, spacingM: 0.25, facing: 'center', seed: 7 },
              motion: { kind: 'vat', clip },
            }
          : {
              id: CROWD_ID,
              source,
              // On the floor around the model, even when the model is on a table.
              ground: 'floor',
              formation: {
                kind: 'cluster',
                count: 120,
                spacingM: 0.22,
                facing: 'random',
                scaleJitter: 0.15,
                seed: 11,
              },
              motion: { kind: 'sway' },
            },
      );
    };
    if (settings.crowd !== 'none') void showCrowd(settings.crowd, false);
    /** A new model brings a crowd of its own kind. */
    const refreshCrowd = (): Promise<void> =>
      settings.crowd === 'none' ? Promise.resolve() : showCrowd(settings.crowd, false);
    const crowdLevel = () => ({
      id: 'hello-crowd',
      title: 'app.crowd.title',
      legend: 'app.crowd.legend',
      items: [
        {
          type: 'options' as const,
          label: 'app.crowd.label',
          value: () => settings.crowd,
          choices: CROWDS.map((c) => ({ value: c, label: `app.crowd.${c}.label` })),
          onChoose: (value: string) => void showCrowd(CROWDS.find((c) => c === value) ?? 'none'),
        },
      ],
    });
    const modelLevel = () => ({
      id: 'hello-model',
      title: 'app.model.title',
      // The chosen model's credit (5.1): what its license asks to show.
      legend: () =>
        settings.model === 'ghost' && ghost
          ? ctx.i18n.t('app.model.credit.legend', { line: creditLine(ghost.credit) })
          : settings.model === 'drawing'
            ? ctx.i18n.t('app.model.drawingCredit.legend')
            : ctx.i18n.t('app.model.cubeCredit.legend'),
      items: [
        {
          type: 'options' as const,
          label: 'app.model.label',
          value: () => settings.model,
          // "Mi dibujo" only once the drawing page kept one.
          choices: MODELS.filter((m) => m !== 'drawing' || storedDrawing).map((m) => ({
            value: m,
            label: `app.model.${m}.label`,
          })),
          onChoose: (value: string) => choose(MODELS.find((m) => m === value) ?? 'cube'),
        },
      ],
    });

    const colourLevel = () => ({
      id: 'hello-colour',
      title: 'app.colour.title',
      legend: 'app.colour.legend',
      items: [
        {
          type: 'options' as const,
          label: 'app.colour.label',
          value: () => settings.colour,
          choices: Object.keys(COLOURS).map((c) => ({ value: c, label: `app.colour.${c}.label` })),
          onChoose: (value: string) => {
            settings.colour = value;
            cube.setFrontColour(COLOURS[value] ?? '#ff7a1a');
          },
        },
      ],
    });

    // hello-ar's settings, in the viewer's gear column (UI-12), next to the kit's own
    // (the camera dimmer, Surfaces, the hand). Lower orders sit closer to the gear.
    const settingsItems: SettingItem[] = [
      {
        id: 'hello-spin',
        order: 10,
        type: 'toggle',
        icon: '⟳',
        label: 'app.spin.label',
        checked: () => settings.spin,
        onToggle: (next) => {
          settings.spin = next;
        },
      },
      {
        id: 'hello-model',
        order: 20,
        type: 'submenu',
        icon: '👻',
        label: 'app.model.label',
        valueLabel: () => ctx.i18n.t(`app.model.${settings.model}.label`),
        level: modelLevel,
      },
      {
        id: 'hello-crowd',
        order: 25,
        type: 'submenu',
        icon: '👥',
        label: 'app.crowd.label',
        valueLabel: () => ctx.i18n.t(`app.crowd.${settings.crowd}.label`),
        level: crowdLevel,
      },
      {
        id: 'hello-colour',
        order: 30,
        type: 'submenu',
        icon: '🎨',
        label: 'app.colour.label',
        valueLabel: () => ctx.i18n.t(`app.colour.${settings.colour}.label`),
        level: colourLevel,
      },
      {
        id: 'hello-size',
        order: 40,
        type: 'slider',
        label: 'app.size.label',
        min: 0.5,
        max: 3,
        step: 0.25,
        value: () => settings.size,
        format: (v) => `${Math.round(modelHeightM() * 100 * v)} cm`,
        onInput: (v) => {
          settings.size = v;
          applySize();
        },
      },
      {
        id: 'hello-occlusion',
        order: 50,
        type: 'toggle',
        icon: '◐',
        label: 'app.occlusion.label',
        help: 'app.occlusion.hint',
        checked: () => depth.occlusion(),
        onToggle: (next) => depth.setOcclusion(next),
        hidden: () => depth.status() === 'unavailable',
      },
    ];
    for (const item of settingsItems) ctx.ui.settings.add(item);

    // An arrow on the screen edge when the model is out of view (UI-09).
    const world = new Vector3();
    ctx.ui.edge.track('hello-cube', {
      label: 'app.cube.label',
      position: () => (cube.mesh.parent ? cube.mesh.getWorldPosition(world) : undefined),
    });
    ctx.ui.edge.track('hello-drawing', {
      label: 'app.model.drawing.label',
      position: () =>
        drawing && drawing.object.parent ? drawing.object.getWorldPosition(world) : undefined,
    });
    ctx.ui.edge.track('hello-ghost', {
      label: 'app.model.ghost.label',
      position: () =>
        ghost && ghost.object.parent ? ghost.object.getWorldPosition(world) : undefined,
    });
  },
  onFrame(ctx, frame) {
    if (settings.spin) model.rotation.y += (frame.deltaMs / 1000) * 0.8;
    if (!ghost) return;
    // The phone's own field of view sets the switching distances (3.2).
    ghost.fitToCamera(ctx.camera);
    const level = ghost.level();
    if (ghost.object.parent && level !== lastLevel) {
      lastLevel = level;
      ctx.events.push('asset-level', {
        id: ghost.manifest.id,
        level,
        distanceM:
          Math.round(ctx.camera.position.distanceTo(ghost.object.getWorldPosition(levelAt)) * 100) /
          100,
      });
    }
  },
});
