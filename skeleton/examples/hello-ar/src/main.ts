/**
 * hello-ar: the smallest HauntKit app. A 10 cm cube whose faces are labelled
 * (+Z is "FRONT", facing the user) so scale and orientation can be checked,
 * plus a settings level that exercises every kind of bar item.
 */
import {
  createARApp,
  createDepthModule,
  createMarksModule,
  createSpacesModule,
} from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import {
  BoxGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import en from './locales/en.json';
import es from './locales/es.json';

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
const settings = { spin: false, size: 1, colour: 'orange' };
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
const applySize = (): void => {
  cube.mesh.scale.setScalar(settings.size);
  cube.mesh.position.y = (CUBE_SIZE_M * settings.size) / 2; // pivot at the base: it rests on the surface
};
applySize();

await createARApp({
  manifest: {
    version: 1,
    id: 'hello-ar',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes', 'light', 'depth'] },
    fallback: 'preview',
    placement: { surface: 'horizontal', footprintM: [0.2, 0.2], far: true },
  },
  strings: { en, es },
  modules: [depth, marks, space],
  build(ctx) {
    ctx.content.add(cube.mesh);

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

    ctx.ui.button({
      id: 'hello-settings',
      icon: '⚙',
      label: 'app.settings.label',
      onPress: () =>
        ctx.ui.menu.open({
          id: 'hello-settings',
          title: 'app.settings.title',
          legend: 'app.settings.legend',
          items: () => [
            {
              type: 'toggle',
              icon: '⟳',
              label: 'app.spin.label',
              checked: () => settings.spin,
              onToggle: (next) => {
                settings.spin = next;
              },
            },
            {
              type: 'submenu',
              icon: '🎨',
              label: 'app.colour.label',
              valueLabel: () => ctx.i18n.t(`app.colour.${settings.colour}.label`),
              level: colourLevel,
            },
            {
              type: 'slider',
              label: 'app.size.label',
              min: 0.5,
              max: 3,
              step: 0.25,
              value: () => settings.size,
              format: (v) => `${Math.round(CUBE_SIZE_M * 100 * v)} cm`,
              onInput: (v) => {
                settings.size = v;
                applySize();
              },
            },
            {
              type: 'toggle',
              icon: '◐',
              label: 'app.occlusion.label',
              help: 'app.occlusion.hint',
              checked: () => depth.occlusion(),
              onToggle: (next) => depth.setOcclusion(next),
              hidden: () => depth.status() === 'unavailable',
            },
            // The kit's Surfaces section: review, correct, find the floor again (FN-022).
            ctx.ui.surfaces.item(),
          ],
        }),
    });

    // An arrow on the screen edge when the cube is out of view (UI-09).
    const world = new Vector3();
    ctx.ui.edge.track('hello-cube', {
      label: 'app.cube.label',
      position: () => cube.mesh.getWorldPosition(world),
    });
  },
  onFrame(_ctx, frame) {
    if (settings.spin) cube.mesh.rotation.y += (frame.deltaMs / 1000) * 0.8;
  },
});
