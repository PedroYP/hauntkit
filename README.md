# HauntKit

**A reusable mobile AR skeleton with a Kiro development layer.** Clone it and build an AR app that already handles the hard, repetitive parts of handheld AR: explained permissions, guided scanning, placement, surfaces people can see and correct, tracking loss and recovery, depth occlusion, adaptive quality, and an AR interface that keeps the scene clear. Built for the Kiroween 2026 _Skeleton Crew_ track.

## Try it now

Live site (HTTPS, free, no keys): **https://pedroyp.github.io/hauntkit/**

| App                                                                       | What it does                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Z-Day Drill](https://pedroyp.github.io/hauntkit/z-day-drill/)            | An earthquake drill at home. Mark the unsafe spots, the safe spots, your escape route and the meeting point, step by step. When the ground shakes, zombies drawn on paper rise where the danger is: drop, cover and hold on, then follow the gold trail to the gold zone. |
| [Plaque Attack](https://pedroyp.github.io/hauntkit/plaque-attack/)        | A giant mouth on your table. Learn to brush with a 3D brush and arrows (modified Bass, Fones for children), brush the plaque away in a 60 s game, and point at any tooth to see its name and FDI number.                                                                  |
| [hello-ar](https://pedroyp.github.io/hauntkit/hello-ar/)                  | The smallest app on the kit: a 10 cm cube.                                                                                                                                                                                                                                |
| [Drawing to 3D](https://pedroyp.github.io/hauntkit/hello-ar/drawing.html) | Photograph a drawing on paper and see it in 3D and in AR, in the browser.                                                                                                                                                                                                 |

Full AR needs **Chrome on an Android phone with ARCore**. Safari has no WebXR, so iPhone and desktop browsers show a 3D view. On a desktop, add `?emulate` to an app's address to try the AR flow in an emulated room.

## What the kit gives every app

- **Viewer** (`createARApp` in [`skeleton/packages/viewer`](skeleton/packages/viewer)): entering AR, a scanning stage with coaching, placement and anchors, surfaces classified with doubt and correctable, tracking recovery that says what happened, depth occlusion where the phone supports it, adaptive quality tiers, light estimation, themes, and English and Spanish strings.
- **AR interface:** one bottom bar with levels, confirmations only for what cannot be undone, edge arrows to content out of view, and a settings gear. The 50 UI and tracking rules in [`skeleton/docs/design-rules.md`](skeleton/docs/design-rules.md) each come with a source and the code or test that enforces them.
- **Marks and spaces:** tag what is around you, realign a saved space with two points, and place far away on the floor.
- **Assets:** an `asset.json` contract with licence and scale checks, levels of detail, and a validation CLI ([`skeleton/packages/assets`](skeleton/packages/assets)).
- **Crowds:** instanced characters with baked vertex animation and formations.
- **Drawing to 3D:** instant in the browser, or the Studio pipeline (2 to 4 drawings, renders, outline scores, a review page) with Blender rigging and a baked walk ([`skeleton/packages/drawing`](skeleton/packages/drawing), [`skeleton/tools/cli`](skeleton/tools/cli)).

## The Kiro layer

- **Steering** for the product, the structure, the stack, the logbook and the language policy ([`.kiro/steering/`](.kiro/steering/)).
- **Specs:** one per module, with requirements, a design and tasks, and a roadmap ([`.kiro/specs/`](.kiro/specs/)).
- **Hooks:** they validate assets, Studio folders and locale files on save, run the tests and the logbook check after a task, and start a session with the environment doctor ([`.kiro/hooks/`](.kiro/hooks/)).
- **Agent and skills:** the `asset-artist` agent turns drawings into checked 3D assets. The `device-test-session` and `drawing-to-3d` skills cover phone testing and drawing to 3D.
- **Device MCP server** ([`skeleton/tools/device-mcp`](skeleton/tools/device-mcp)): it lets Kiro see the phone. It reads the live AR session over Chrome DevTools, takes screenshots, records the screen with telemetry, makes contact sheets and runs guided tests that ask the person first.

## Run it locally

Requirements: Node.js 22.12 or newer, and git. For phone testing you also need an Android phone with ARCore, USB debugging and the Android platform tools.

```bash
npm install
npm run doctor                          # what this machine and the connected phone can do
npm test                                # unit and property-based tests
npm run dev -w @hauntkit/z-day-drill    # http://localhost:5180
npm run dev -w @hauntkit/plaque-attack  # http://localhost:5190
npm run dev -w @hauntkit/example-hello-ar  # http://localhost:5170
```

WebXR needs HTTPS or `localhost`. To open a dev server on the phone, run `adb reverse tcp:5180 tcp:5180` (with that app's port) and open `http://localhost:5180` in Chrome on the phone. On Windows, if PowerShell blocks `npm`, use `npm.cmd`.

## Repository

| Path                             | What it is                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------- |
| [`.kiro/`](.kiro/)               | Steering, specs, hooks, agents, skills and MCP configuration                             |
| [`skeleton/`](skeleton/)         | The kit: viewer, assets, drawing to 3D, CLI, doctor, device MCP server, hello-ar         |
| [`apps/`](apps/)                 | Two apps built on the kit: **Z-Day Drill** and **Plaque Attack**                         |
| [`docs/logbook/`](docs/logbook/) | Journal, 31 decisions (ADRs), sources, field notes from the phone, and how Kiro was used |

## Status

The kit tasks are done: viewer, AR interface, surfaces, tracking and recovery, depth, marks and spaces, assets, crowds, drawing to 3D, Studio and Blender rigging. Both apps are playable in their demo scope.

Not built yet:

- the geo package and the OpenStreetMap tabletop;
- the app template and the `ar-guide` agent;
- the lessons module;
- licensed dental models;
- the Kiro Power.

Progress: [`.kiro/specs/roadmap/tasks.md`](.kiro/specs/roadmap/tasks.md).

## License

Code: [MIT](LICENSE). Third-party data and assets keep their own licenses: see [NOTICE.md](NOTICE.md).
