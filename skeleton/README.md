# skeleton/: the HauntKit kit

Everything an AR app reuses lives here. Apps in `apps/` depend on these packages and never the other way round.

| Path                | Status                     | What it gives you                                                                                                                                                                                                                                                              |
| ------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/viewer`   | AR, preview and UI (T02–5) | `createARApp(config)`, capability object, platform adapters (WebXR, 3D preview, desktop emulation with `?emulate`), stage and placement rules, reticle, the AR interface (`ctx.ui`: bottom bar with levels, confirmations, notices, hints, edge arrows), modules, i18n, themes |
| `docs`              | started (T05)              | [`design-rules.md`](docs/design-rules.md): the interface rules every app inherits, each with its source, the code that enforces it and its test                                                                                                                                |
| `tools/doctor`      | done (T01)                 | `npm run doctor`: phone, ARCore, Chrome, ffmpeg, Blender, NVIDIA GPU and the capability tiers this machine supports                                                                                                                                                            |
| `tools/device-mcp`  | done (T04)                 | MCP server for the phone: open the app, live viewer state, screenshots, recordings with telemetry and contact sheets, logcat, battery and heat                                                                                                                                 |
| `examples/hello-ar` | done (T02–T05)             | The smallest app: a 10 cm cube with labelled faces and a settings level that uses every kind of bar item; e2e tests in `e2e/`                                                                                                                                                  |

## The smallest app

```ts
import { createARApp } from '@hauntkit/viewer';
import '@hauntkit/viewer/styles.css';

await createARApp({
  manifest: {
    version: 1,
    id: 'my-app',
    title: 'app.title.title',
    capabilities: { required: ['hitTest'], optional: ['anchors', 'planes'] },
    fallback: 'preview',
  },
  strings: { en: { 'app.title.title': 'My app' }, es: { 'app.title.title': 'Mi app' } },
  build(ctx) {
    // add meshes to ctx.content: metres, +Y up, the content's +Z faces the user
  },
});
```

Run it: `npm run dev -w @hauntkit/example-hello-ar`, then open `http://localhost:5170`. Add `?preview` to force the 3D view, `?lang=es` for Spanish.

## Controls in the AR session

Apps never draw their own panels over the scene. They add controls to the bottom bar through `ctx.ui` (rules UI-01 to UI-10):

```ts
build(ctx) {
  ctx.ui.button({
    id: 'my-settings',
    icon: '⚙',
    label: 'app.settings.label', // i18n keys; labels have a 24-character budget
    onPress: () =>
      ctx.ui.menu.open({
        id: 'my-settings',
        title: 'app.settings.title',
        legend: 'app.settings.legend', // one line under the scene, above the row
        items: [
          { type: 'toggle', label: 'app.spin.label', checked: () => spin, onToggle: (v) => (spin = v) },
          { type: 'slider', label: 'app.size.label', min: 0.5, max: 3, step: 0.25, value: () => size, onInput: (v) => (size = v) },
          // The kit's Surfaces section: review and correct what the camera understood (TR-18).
          ctx.ui.surfaces.item(),
        ],
      }),
  });
  ctx.ui.edge.track('my-target', { label: 'app.target.label', position: () => target.getWorldPosition(v) });
},
// Irreversible actions ask first: `if (await ctx.ui.confirm({ title, text, action })) deleteAll();`
```
