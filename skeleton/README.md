# skeleton/: the HauntKit kit

Everything an AR app reuses lives here. Apps in `apps/` depend on these packages and never the other way round.

| Path                | Status                            | What it gives you                                                                                                                                      |
| ------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/viewer`   | core done (T02); WebXR next (T03) | `createARApp(config)`, capability object, platform adapters (3D preview now, WebXR in T03), lifecycle hooks, modules, i18n with length budgets, themes |
| `tools/doctor`      | done (T01)                        | `npm run doctor`: phone, ARCore, Chrome, ffmpeg, Blender, NVIDIA GPU and the capability tiers this machine supports                                    |
| `examples/hello-ar` | done (T02)                        | The smallest app: a 10 cm cube with labelled faces                                                                                                     |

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
