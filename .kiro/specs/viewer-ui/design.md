# Design: AR interface system (Task 5)

## Layers

```mermaid
flowchart TB
  subgraph pure["Pure (property-tested)"]
    S["ui/level-stack.ts<br/>open, back, close, replace, breadcrumbs, confirm resolution"]
    PH["ui/phase.ts<br/>which root buttons are visible"]
    E["ui/edge.ts<br/>off-screen arrow position and angle"]
  end
  subgraph dom["DOM"]
    B["ui/bar.ts<br/>root row, level view, notices, hints"]
    EI["ui/edge-indicators.ts"]
  end
  B --> S & PH
  EI --> E
  APP["app.ts: ctx.ui"] --> B & EI
```

## Public API (`ctx.ui`)

```ts
ctx.ui.button({ id, icon, label, phase?, onPress, hint? })   // root bar button
ctx.ui.menu.open(level)        // Level: { id, title, legend?, items, onBack?, onClose?, root?, noBack? }
ctx.ui.menu.back() / close(id) / closeAll() / refresh()
ctx.ui.confirm({ title, text, action, danger? }) → Promise<boolean>
ctx.ui.notice(textKey, params?, durationMs?)
ctx.ui.hint({ icon, textKey, gesture }) → { show(), hide() }
ctx.ui.edge.track(id, () => worldPosition, { labelKey?, icon? }) → untrack()
```

Item types: `button`, `toggle` (`checked()`), `options` (`value()`, `choices`), `slider` (`min`, `max`, `step`, `value()`, `format`), `submenu` (`valueLabel()`, `level()`), `text`, `node`. Labels are i18n keys; values are functions so a repaint shows the current state.

## Layout rules (CSS)

- The bar sits at the bottom inside the safe area: breadcrumbs row (with ‹), one legend line, and one scrollable row of items.
- `flex: 0 0 auto` on buttons, so they never shrink; `mask-image` fades the edge that hides more items.
- Text clamps to one line with an ellipsis; the full text is in `title` and the accessible name.
- No `position: absolute` with `left: 50%` for text; notices sit in the flow.

## Integration

- `createARApp` builds `ctx.ui`. The in-session HUD from T03 becomes the root bar: the exit control is a root button with phase `always`.
- Any open level or confirmation calls `ctx.setCapture('ui', true)`, so the placement reducer ignores taps.
- Exit asks for confirmation when content is placed; reset (new) asks when content is placed.
- Edge indicators are updated in `onFrame`, using the camera projection. Viewport size is read on `resize`, never per frame.
