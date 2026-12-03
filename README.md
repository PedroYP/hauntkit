# HauntKit

**A reusable mobile AR skeleton with a Kiro development layer.** Clone it, talk to the guide agent, and build an AR app that already handles the hard parts of handheld AR: scanning, placement, correctable surfaces, tracking recovery, occlusion, adaptive quality and an AR interface that never covers the scene. Built for the Kiroween 2026 _Skeleton Crew_ track.

> Status: under construction. Done: repository base, Kiro foundation, environment doctor and logbook (T01); viewer core with the 3D preview (T02); real AR on Android with placement and anchors, plus desktop emulation (T03); device tools that let the agent see the phone (T04); the AR interface system and the first design rules (T05); surfaces people can see and correct (T06). Next: tracking, recovery, light and adaptive quality (T07). Progress: [.kiro/specs/roadmap/tasks.md](.kiro/specs/roadmap/tasks.md).

## Repository

| Path                             | What it is                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [`.kiro/`](.kiro/)               | Steering, specs, hooks, agents, skills and MCP configuration                                                             |
| [`skeleton/`](skeleton/)         | The kit: viewer, geo, assets, drawing-to-3D, tools                                                                       |
| [`apps/`](apps/)                 | Two apps built on the kit: **Z-Day Drill** (earthquake and tsunami drills) and **Plaque Attack** (oral-health education) |
| [`docs/logbook/`](docs/logbook/) | Decisions, sources, measurements and how Kiro was used                                                                   |

## Quick start

Requirements: Node.js 22.12 or newer, git. For phone testing: an Android phone with ARCore, USB debugging and the Android platform tools.

```bash
npm install
npm run doctor     # what this machine and the connected phone can do
npm test           # unit and property-based tests
```

On Windows, if PowerShell blocks `npm`, use `npm.cmd` (for example `npm.cmd run doctor`).

## License

Code: [MIT](LICENSE). OpenStreetMap data: © OpenStreetMap contributors, ODbL 1.0. Each 3D asset declares its own license in its `asset.json`.
