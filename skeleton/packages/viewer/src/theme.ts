/**
 * Themes change colours, type and sizes through CSS custom properties.
 * They never change the structure of the viewer UI.
 */
import type { Theme } from './config.ts';

export const THEME_VARIABLES: Readonly<Record<keyof Theme, string>> = {
  accent: '--hk-accent',
  accent2: '--hk-accent-2',
  panel: '--hk-panel',
  panelLight: '--hk-panel-light',
  text: '--hk-text',
  text2: '--hk-text-2',
  border: '--hk-border',
  danger: '--hk-danger',
  success: '--hk-success',
  background: '--hk-background',
  font: '--hk-font',
  radiusPx: '--hk-radius',
  buttonHeightPx: '--hk-button-height',
};

export function themeToCssVariables(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(THEME_VARIABLES) as (keyof Theme)[]) {
    const value = theme[key];
    out[THEME_VARIABLES[key]] = typeof value === 'number' ? `${value}px` : value;
  }
  return out;
}

export function applyTheme(theme: Theme, root: HTMLElement): void {
  for (const [name, value] of Object.entries(themeToCssVariables(theme)))
    root.style.setProperty(name, value);
}
