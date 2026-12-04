# ADR-024: One asset contract with glTF's axes, Scene Viewer's limits and levels of detail by screen height

## Status

Accepted. 2026-12-03. Task: T10.

## Context

Every app built on HauntKit places 3D models that come from different places: the drawing-to-3D pipeline (T12 to T16), models imported with their own licenses (T28), and models written by code. In AR a model must come in at its real size, standing on its base, facing the person, and it must stay light enough for a phone that already runs at 12 to 25 frames per second at 50 to 55 °C (FN-023 to FN-030, measured).

Facts the contract builds on (**not verified** by us; from the sources below):

- glTF 2.0 measures in metres, with +Y up; the front of an asset faces +Z.
- Google's Scene Viewer, the platform's own AR model viewer, recommends at most 100,000 triangles, with 30,000 to 50,000 as the ideal range. It also recommends at most 10 materials and textures up to 2048 × 2048, and warns above 10 MB (15 MB is its maximum).
- three.js ships a Meshopt decoder and a `LOD` object with hysteresis. Engines choose levels of detail by the share of the screen height the object fills, so the choice does not depend on the camera's field of view.

## Options

1. **Load any glTF as it comes.** Nothing to write. But a Z-up export lies on its side, a model in centimetres is 100 times too big, and a model without a license cannot be published (ADR-008).
2. **Fix models at load time.** Guess the up axis and the scale, and recentre the pivot. This hides mistakes, and the guesses are wrong for flat or symmetric models.
3. **A declared contract, checked before the app runs.** Each model ships with an `asset.json` file. It declares the real size, the levels of detail and the license. The axes and the pivot are fixed. A validator compares the file with each GLB and refuses what does not fit.

## Decision

Option 3. Errors are found once, by the author, with a message that names the fix. The app never guesses at run time.

- **Axes and units:** those of glTF 2.0: metres, +Y up, the front facing +Z. The pivot is the centre of the base, so a model rests on the surface where it is placed.
- **Scale:** `sizeM` declares width, height and depth. Each GLB's bounds must match within 3 %, the tolerance ADR-004 uses for drawn heights. When the declared height matches the depth instead, the message says the model looks Z-up.
- **Budgets:** Scene Viewer's limits. Over 100,000 triangles in any level is an error. Over 50,000 in the most detailed level is a warning, because an app places several models.
- **Levels of detail:** one to four GLB files, from most to least detailed. Each level says from what share of the view's height it shows, and the last one shows from 0. The loader turns those shares into distances for the camera's field of view, and uses three.js `LOD` with 15 % hysteresis.
- **Progressive loading:** the least detailed level loads first and shows at once; the others replace it as they arrive.
- **Compression:** `EXT_meshopt_compression` for geometry, whose decoder ships with three.js and is free. WebP textures load without setup. KTX2 textures need a transcoder that each app must serve; they are refused until the Studio (T13) needs them.
- **License:** an SPDX identifier is required (ADR-008). CC BY licenses also need the author and the source, and non-commercial or no-derivatives licenses get a warning. Each loaded asset gives its credit line, so an app can show it.
- **Tools:** the `hk` command validates, builds levels of detail, and writes the contract as a JSON Schema for editors. A Kiro hook validates an `asset.json` when it is saved.

## Consequences

- Authors run `npm run hk -- assets validate` and get a list of problems, each with its fix.
- Apps call `loadAsset(url)` and place the object it returns, with nothing to correct.
- The drawing pipeline (T12 to T16) must write `asset.json`; the contract is its output format (R6.3).
- The thresholds (3 %, 50,000, 15 %, the screen shares) are ours. Phone sessions will show whether the level switches are seen as popping or as a frame rate change. If they are, the shares or the hysteresis change, not the contract.
- KTX2 is not supported yet. An asset that needs it fails validation with a message that says so.

## Sources

- glTF 2.0 specification, section 3.4 "Coordinate System and Units": https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html (read 2026-12-03).
- Google ARCore, Scene Viewer, "File requirements for models": https://developers.google.com/ar/develop/scene-viewer (read 2026-12-03).
- Unity manual, LOD Group, "Transition (% Screen Size)": https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/lod/lod-group/class-lodgroup (read 2026-12-03).
- glTF Transform 4.5.1, `simplify`, `meshopt` and `getBounds`: https://gltf-transform.dev (read 2026-12-03 through Context7).
- ADR-004 (one real length, 3 %), ADR-008 (licenses).
