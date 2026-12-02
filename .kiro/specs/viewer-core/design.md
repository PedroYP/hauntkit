# Design: Viewer core (Task 2)

## Module map

```mermaid
flowchart TB
  APP["createARApp(config)  app.ts"] --> CFG["config.ts (zod: manifest, theme)"]
  APP --> I18N["i18n/ (resolve language, t(), checkStrings)"]
  APP --> THEME["theme.ts (tokens → CSS vars)"]
  APP --> CAPS["capabilities.ts (features, requirements, tier)"]
  APP --> LIFE["lifecycle.ts (hook dispatch, error capture)"]
  APP --> MODS["modules.ts (dependency order)"]
  APP --> LOG["events.ts (bounded event log)"]
  APP --> AD["platform/adapter.ts"]
  AD --> PV["platform/preview.ts (orbit camera, grid, table)"]
  AD -. Task 3 .-> XR["platform/webxr.ts"]
```

Pure modules (`config`, `capabilities`, `lifecycle`, `modules`, `events`, `i18n/*`, `theme`) have no DOM or three.js imports and are property-tested. `app.ts` and `platform/preview.ts` are the DOM and three.js shell.

## Key types

```ts
type Capability =
  | 'hitTest'
  | 'anchors'
  | 'planes'
  | 'depth'
  | 'light'
  | 'domOverlay'
  | 'cameraAccess'
  | 'geolocation'
  | 'orientation';

interface Capabilities {
  platform: 'webxr' | 'preview' | 'emulated';
  immersiveAR: boolean;
  hitTest: boolean;
  anchors: boolean;
  planes: boolean;
  depth: 'none' | 'cpu' | 'gpu';
  light: boolean;
  domOverlay: boolean;
  cameraAccess: boolean;
  geolocation: boolean;
  orientation: 'none' | 'relative' | 'absolute';
  input: ('touch' | 'mouse' | 'hand' | 'controller')[];
  simulated: Capability[]; // satisfied by simulation (preview), not by hardware
}

interface PlatformAdapter {
  readonly kind: Capabilities['platform'];
  capabilities(): Capabilities;
  start(host: AdapterHost): Promise<void>;
  stop(): Promise<void>;
}
```

The preview adapter reports hit-test, anchors and planes as **simulated**, so modules can behave the same way while the UI can say that the result is simulated.

## Strings and budgets

Keys are English identifiers ending in a type suffix. The suffix sets the budget, measured per language:

| Suffix                       | Max characters | Use                                                         |
| ---------------------------- | -------------- | ----------------------------------------------------------- |
| `.label`                     | 24             | buttons and chips                                           |
| `.title`                     | 32             | level titles, screen titles                                 |
| `.legend`, `.hint`, `.toast` | 52             | one line at 393 px (field lesson; to be re-measured in T05) |
| `.body`                      | 280            | onboarding and permission explanations shown before AR      |

Placeholders `{name}` must match across languages. The checker runs in tests and in a hook on save.

## Language resolution order

`?lang=` query → stored preference (`localStorage['hk.lang']`) → `navigator.languages` (primary subtag) → `en`.

## Device tier

Base tier from capabilities and hardware: `high` with depth and at least 6 GB of memory and 8 cores; `low` with at most 3 GB or 4 cores; `medium` otherwise. A measured loop p90 above 28 ms lowers the tier by one, and above 45 ms by two. Unknown memory counts as `medium`. The tier controls LOD, crowd size, shadows and occlusion in later tasks.
