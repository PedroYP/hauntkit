# skeleton/: the HauntKit kit

Everything an AR app reuses lives here. Apps in `apps/` depend on these packages and never the other way round.

| Path                | Status                         | What it gives you                                                                                                                                                                                                  |
| ------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/viewer`   | AR and preview done (T02, T03) | `createARApp(config)`, capability object, platform adapters (WebXR, 3D preview, desktop emulation with `?emulate`), stage and placement rules, reticle, lifecycle hooks, modules, i18n with length budgets, themes |
| `tools/doctor`      | done (T01)                     | `npm run doctor`: phone, ARCore, Chrome, ffmpeg, Blender, NVIDIA GPU and the capability tiers this machine supports                                                                                                |
| `tools/device-mcp`  | done (T04)                     | MCP server for the phone: open the app, live viewer state, screenshots, recordings with telemetry and contact sheets, logcat, battery and heat                                                                     |
| `examples/hello-ar` | done (T02, T03)                | The smallest app: a 10 cm cube with labelled faces; e2e tests in `e2e/`                                                                                                                                            |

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
