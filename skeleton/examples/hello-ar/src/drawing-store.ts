/**
 * The person's last drawing, kept on this device (T12): the photo, already reduced, and
 * the size they declared. The model is rebuilt from it in about a second, so nothing
 * heavier than the photo is stored.
 */
import { drawingToModel, imageFromBlob, type DrawingModel } from '@hauntkit/drawing';

const KEY = 'hk.hello-ar.drawing';

export interface StoredDrawing {
  /** A JPEG data URL, at most PHOTO_SIDE across. */
  photo: string;
  heightM: number;
  /** Undefined: round cross-sections. */
  depthM?: number;
}

/** Longest side of the stored photo: enough for the texture (512) and the outline. */
export const PHOTO_SIDE = 768;

export function loadDrawing(): StoredDrawing | undefined {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as Partial<StoredDrawing>;
    if (typeof v.photo !== 'string' || !v.photo.startsWith('data:image/')) return undefined;
    if (typeof v.heightM !== 'number' || !(v.heightM > 0)) return undefined;
    return {
      photo: v.photo,
      heightM: v.heightM,
      ...(typeof v.depthM === 'number' && v.depthM > 0 ? { depthM: v.depthM } : {}),
    };
  } catch {
    return undefined;
  }
}

/** False when the device refused to keep it (storage full or blocked). */
export function saveDrawing(d: StoredDrawing): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

/** The stored drawing's model, rebuilt. */
export async function modelOf(d: StoredDrawing): Promise<DrawingModel> {
  const blob = await (await fetch(d.photo)).blob();
  const img = await imageFromBlob(blob);
  return drawingToModel(img, {
    heightM: d.heightM,
    ...(d.depthM !== undefined ? { depthM: d.depthM } : {}),
  });
}
