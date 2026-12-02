/**
 * hello-ar: the smallest HauntKit app. A 10 cm cube whose faces are labelled
 * (+Z is "FRONT", facing the user) so scale and orientation can be checked.
 */
import { createARApp } from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';
import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import en from './locales/en.json';
import es from './locales/es.json';

const CUBE_SIZE_M = 0.1;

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

function labelledCube(): Mesh {
  // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z
  const faces: [string, string][] = [
    ['+X', '#ff8a80'],
    ['-X', '#ffd180'],
    ['TOP', '#b9f6ca'],
    ['-Y', '#cfd8dc'],
    ['FRONT', '#ff7a1a'],
    ['BACK', '#82b1ff'],
  ];
  const materials = faces.map(
    ([label, color]) =>
      new MeshStandardMaterial({ map: faceTexture(label, color), roughness: 0.6 }),
  );
  const cube = new Mesh(new BoxGeometry(CUBE_SIZE_M, CUBE_SIZE_M, CUBE_SIZE_M), materials);
  cube.name = 'hello-cube';
  cube.position.y = CUBE_SIZE_M / 2; // pivot at the base: it rests on the surface
  return cube;
}

await createARApp({
  manifest: {
    version: 1,
    id: 'hello-ar',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes', 'light'] },
    fallback: 'preview',
    placement: { surface: 'horizontal', footprintM: [0.2, 0.2] },
  },
  strings: { en, es },
  build(ctx) {
    ctx.content.add(labelledCube());
  },
});
