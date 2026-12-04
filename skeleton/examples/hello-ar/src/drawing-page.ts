/**
 * hello-ar's drawing page (T12, ADR-028): photograph a drawing, see what was found, set its
 * real height and thickness, turn it round in 3D, then see it in AR. Before AR, so the
 * camera app and the file picker never interrupt a session.
 */
import {
  atlasTexture,
  drawingMesh,
  drawingToModel,
  imageFromBlob,
  type DrawingModel,
  type RgbaImage,
} from '@hauntkit/drawing';
import { createTranslator, LANGUAGE_STORAGE_KEY, resolveLanguage } from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import {
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type Mesh,
} from 'three';
import en from './locales/en.json';
import es from './locales/es.json';
import { loadDrawing, PHOTO_SIDE, saveDrawing } from './drawing-store.ts';

const root = document.getElementById('hk-drawing');
if (!root) throw new Error('#hk-drawing is missing');
const params = new URLSearchParams(location.search);
const stored = (() => {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
})();
const lang = resolveLanguage({
  available: ['en', 'es'],
  query: params.get('lang'),
  stored,
  browser: navigator.languages,
});
const i18n = createTranslator({ en, es }, lang);
const t = i18n.t;
document.documentElement.lang = i18n.lang;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
};

// Layout: everything in one column; the 3D view is the page's main picture.
const title = el('h1', 'hk-start__title', t('app.drawing.title.title'));
const intro = el('p', 'hk-start__body', t('app.drawing.intro.body'));
const pick = el('label', 'hk-button hk-button--primary hk-drawing__pick');
const input = el('input', 'hk-drawing__input');
input.type = 'file';
input.accept = 'image/*';
pick.append(input, document.createTextNode(t('app.drawing.pick.label')));
const status = el('p', 'hk-line hk-drawing__status');
status.setAttribute('role', 'status');
status.setAttribute('aria-live', 'polite');
const views = el('div', 'hk-drawing__views');
const photoCanvas = el('canvas', 'hk-drawing__photo');
const viewCanvas = el('canvas', 'hk-drawing__view');
views.append(photoCanvas, viewCanvas);
const slider = (key: string, min: number, max: number, value: number, step: number) => {
  const wrap = el('label', 'hk-slider hk-drawing__slider');
  const name = el('span', 'hk-slider__label', t(key));
  const range = el('input', 'hk-slider__input');
  range.type = 'range';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(value);
  range.setAttribute('aria-label', t(key));
  const out = el('output', 'hk-slider__value');
  wrap.append(name, range, out);
  return { wrap, range, out };
};
const previous = loadDrawing();
const height = slider(
  'app.drawing.height.label',
  5,
  200,
  Math.round((previous?.heightM ?? 0.3) * 100),
  1,
);
const depth = slider('app.drawing.depth.label', 30, 150, 100, 5);
const toAr = el('button', 'hk-button hk-button--primary', t('app.drawing.ar.label'));
toAr.type = 'button';
toAr.disabled = true;
const back = el('a', 'hk-button hk-button--small', t('app.drawing.back.label'));
back.href = `./?lang=${i18n.lang}`;
const actions = el('div', 'hk-start__links');
actions.append(toAr, back);
root.append(title, intro, pick, status, views, height.wrap, depth.wrap, actions);

const say = (key: string, params?: Record<string, string | number>): void => {
  status.textContent = t(key, params);
  status.classList.toggle('hk-line--warning', key.includes('.problem.'));
};
say('app.drawing.start.legend');

// The 3D view: the model turning slowly, lit like the AR scene's defaults.
const renderer = new WebGLRenderer({ canvas: viewCanvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
const scene = new Scene();
scene.add(new HemisphereLight(0xffffff, 0x404050, 1.4));
const sun = new DirectionalLight(0xffffff, 1.6);
sun.position.set(1.5, 3, 2);
scene.add(sun);
const camera = new PerspectiveCamera(40, 1, 0.01, 100);
const turntable = new Group();
scene.add(turntable);
let shown: Mesh | undefined;
const resize = (): void => {
  const w = viewCanvas.clientWidth || 300;
  const h = viewCanvas.clientHeight || 300;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
};
renderer.setAnimationLoop((ms) => {
  turntable.rotation.y = ms / 2500;
  resize();
  renderer.render(scene, camera);
});

let photo: RgbaImage | undefined;
let model: DrawingModel | undefined;

/** The photo with the found outline over it: the person sees what will become 3D. */
const paintPhoto = (img: RgbaImage, m: DrawingModel): void => {
  const seg = m.segmentation;
  photoCanvas.width = img.width;
  photoCanvas.height = img.height;
  const g = photoCanvas.getContext('2d');
  if (!g) return;
  g.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const sx = img.width / seg.width;
  const sy = img.height / seg.height;
  g.fillStyle = '#ff7a1a';
  for (let y = 0; y < seg.height; y += 1)
    for (let x = 0; x < seg.width; x += 1) {
      const i = y * seg.width + x;
      if (!seg.mask[i]) continue;
      const edge =
        !seg.mask[i - 1] ||
        !seg.mask[i + 1] ||
        !seg.mask[i - seg.width] ||
        !seg.mask[i + seg.width];
      if (edge) g.fillRect(x * sx - sx / 2, y * sy - sy / 2, sx * 2, sy * 2);
    }
};

const build = (): void => {
  if (!photo) return;
  const heightM = Number(height.range.value) / 100;
  height.out.textContent = `${height.range.value} cm`;
  // Thickness: a share of the round cross-sections (100 %); a second build only when changed.
  const share = Number(depth.range.value) / 100;
  const started = performance.now();
  model = drawingToModel(photo, { heightM });
  if (share !== 1 && model.levels.length > 0)
    model = drawingToModel(photo, { heightM, depthM: model.sizeM.depth * share });
  const ms = Math.round(performance.now() - started);
  const depthM = model.sizeM.depth;
  depth.out.textContent = `${Math.round(depthM * 100)} cm`;
  paintPhoto(photo, model);
  if (shown) {
    turntable.remove(shown);
    shown.geometry.dispose();
  }
  shown = undefined;
  const problem = model.problems[0];
  toAr.disabled = model.levels.length === 0;
  if (model.levels.length === 0) {
    say(`app.drawing.problem.${problem ?? 'no-drawing'}.legend`);
    return;
  }
  shown = drawingMesh(model, 0, atlasTexture(model.texture));
  turntable.add(shown);
  // Frame the model: its height fills about two thirds of the view.
  const box = new Box3().setFromObject(shown);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const dist = (Math.max(size.y, size.x) / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.5;
  camera.position.set(0, centre.y + size.y * 0.15, dist);
  camera.lookAt(0, centre.y, 0);
  if (problem) say(`app.drawing.problem.${problem}.legend`);
  else
    say('app.drawing.ready.legend', {
      height: Math.round(heightM * 100),
      depth: Math.round(model.sizeM.depth * 100),
    });
  if (import.meta.env.DEV)
    (window as unknown as { __hkDrawing: unknown }).__hkDrawing = {
      ms,
      problems: [...model.problems],
      sizeM: { ...model.sizeM },
      triangles: model.levels.map((l) => l.triangles),
      depthM,
    };
};

input.addEventListener('change', () => {
  const file = input.files?.[0];
  if (!file) return;
  say('app.drawing.working.legend');
  // Let the line paint before the work starts.
  setTimeout(() => {
    imageFromBlob(file, PHOTO_SIDE).then(
      (img) => {
        photo = img;
        build();
      },
      () => say('app.drawing.problem.unreadable.legend'),
    );
  }, 30);
});
for (const s of [height, depth]) s.range.addEventListener('change', build);
for (const s of [height, depth])
  s.range.addEventListener('input', () => {
    height.out.textContent = `${height.range.value} cm`;
  });
height.out.textContent = `${height.range.value} cm`;
depth.out.textContent = `${depth.range.value} %`;

toAr.addEventListener('click', () => {
  if (!photo || !model || model.levels.length === 0) return;
  // The photo as the page saw it (already reduced), so AR rebuilds the same model.
  const c = document.createElement('canvas');
  c.width = photo.width;
  c.height = photo.height;
  c.getContext('2d')?.putImageData(
    new ImageData(new Uint8ClampedArray(photo.data), photo.width, photo.height),
    0,
    0,
  );
  const ok = saveDrawing({
    photo: c.toDataURL('image/jpeg', 0.9),
    heightM: Number(height.range.value) / 100,
    depthM: model.sizeM.depth,
  });
  if (!ok) {
    say('app.drawing.problem.storage.legend');
    return;
  }
  location.href = `./?model=drawing&lang=${i18n.lang}`;
});
