/**
 * The view standard (ADR-004, DW-06): which drawings to ask for, per kind of subject, and
 * why each one. At most 4 views; the opposite view never improves the shape (its
 * silhouette mirrors the first), it only adds colour; the height is always asked, and the
 * thickness too while there is only one view. Pure.
 */

export const VIEW_KINDS = ['front', 'side', 'back', 'top'] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];

export const SUBJECTS = ['humanoid', 'quadruped', 'winged', 'serpent', 'object', 'round'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** What a view gives: `shape` (a new silhouette direction) or `colour` (texture only). */
export type ViewGain = 'shape' | 'colour';

export interface ViewStep {
  readonly view: ViewKind;
  readonly gain: ViewGain;
  /** i18n key of the one-line reason shown when the view is asked for. */
  readonly reason: string;
}

/** Views per subject, in the order they are asked for (ADR-004). */
export const VIEW_STANDARD: Readonly<Record<Subject, readonly ViewStep[]>> = {
  humanoid: [
    { view: 'front', gain: 'shape', reason: 'drawing.view.humanoid.front.hint' },
    { view: 'side', gain: 'shape', reason: 'drawing.view.humanoid.side.hint' },
    { view: 'back', gain: 'colour', reason: 'drawing.view.humanoid.back.hint' },
  ],
  quadruped: [
    { view: 'side', gain: 'shape', reason: 'drawing.view.quadruped.side.hint' },
    { view: 'front', gain: 'shape', reason: 'drawing.view.quadruped.front.hint' },
    { view: 'top', gain: 'shape', reason: 'drawing.view.quadruped.top.hint' },
  ],
  winged: [
    { view: 'front', gain: 'shape', reason: 'drawing.view.winged.front.hint' },
    { view: 'side', gain: 'shape', reason: 'drawing.view.winged.side.hint' },
    { view: 'top', gain: 'shape', reason: 'drawing.view.winged.top.hint' },
  ],
  serpent: [
    { view: 'top', gain: 'shape', reason: 'drawing.view.serpent.top.hint' },
    { view: 'side', gain: 'shape', reason: 'drawing.view.serpent.side.hint' },
    { view: 'front', gain: 'shape', reason: 'drawing.view.serpent.front.hint' },
  ],
  object: [
    { view: 'front', gain: 'shape', reason: 'drawing.view.object.front.hint' },
    { view: 'side', gain: 'shape', reason: 'drawing.view.object.side.hint' },
    { view: 'top', gain: 'shape', reason: 'drawing.view.object.top.hint' },
  ],
  round: [
    { view: 'front', gain: 'shape', reason: 'drawing.view.round.front.hint' },
    { view: 'side', gain: 'shape', reason: 'drawing.view.round.side.hint' },
  ],
};

export const VIEWS_MAX = 4;

/**
 * The next view to ask for, or undefined when the standard is complete or 4 views are in.
 * With `shapeOnly`, views that only add colour are skipped.
 */
export function nextView(
  subject: Subject,
  have: readonly ViewKind[],
  options: { shapeOnly?: boolean } = {},
): ViewStep | undefined {
  if (have.length >= VIEWS_MAX) return undefined;
  return VIEW_STANDARD[subject].find(
    (s) => !have.includes(s.view) && !(options.shapeOnly && s.gain === 'colour'),
  );
}

/** What the person must still give with these views: always the height; the thickness with one shape view. */
export function sizesToAsk(have: readonly ViewKind[]): ('height' | 'depth')[] {
  const shapes = have.filter((v) => v !== 'back').length;
  return shapes <= 1 ? ['height', 'depth'] : ['height'];
}

/** A view whose silhouette mirrors one already given adds no shape (ADR-004). */
export function addsShape(view: ViewKind, have: readonly ViewKind[]): boolean {
  if (have.includes(view)) return false;
  if (view === 'back') return false;
  return true;
}
