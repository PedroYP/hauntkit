/**
 * Screen orientation (UI-13, ADR-026): the app chooses portrait, landscape or any in its
 * manifest. Chrome locks the orientation the phone has when an AR session starts and
 * refuses `screen.orientation.lock()` during it, so the viewer asks the person to turn the
 * phone before starting. Pure rules, property-tested (P7 in ui-logic.test.ts).
 */

export type OrientationOption = 'portrait' | 'landscape' | 'any';
export type ScreenShape = 'portrait' | 'landscape';
/** `bottom`: the bar along the bottom edge. `side`: the bar as a column on a side edge. */
export type BarLayout = 'bottom' | 'side';

/** Wider than tall is landscape; a square screen counts as portrait. */
export function screenShape(width: number, height: number): ScreenShape {
  return width > height ? 'landscape' : 'portrait';
}

/**
 * The shape the person must turn a handheld device to, or undefined when no turn is
 * needed. A desktop window is never asked to rotate: it shows the 3D view as it is.
 */
export function rotateTo(
  option: OrientationOption,
  shape: ScreenShape,
  handheld: boolean,
): ScreenShape | undefined {
  if (!handheld || option === 'any' || option === shape) return undefined;
  return option;
}

/**
 * Where the bar goes: a side column only on a landscape screen of an app that allows
 * landscape. A portrait app keeps the bottom bar (on a wide desktop window too).
 */
export function barLayout(option: OrientationOption, shape: ScreenShape): BarLayout {
  return option !== 'portrait' && shape === 'landscape' ? 'side' : 'bottom';
}
