# Pitch material

Lines, numbers and moments for the video, the Devpost text and the README. **Rule:** a line moves to "Ready" only when the logbook already backs it (measured or verified). Until then it waits in "Pending evidence" with the task that will back it.

## Ready

- "Only 6 of 52 commercial handheld AR apps tell you when tracking breaks, and none is designed for one-handed use." (Jibon et al. 2025, VRST, p. 5; [sources.md](sources.md))
- "Phones drift: mean drift after walking away and returning ranged from 3.4 cm to 25.1 cm across devices." (Scargill et al. 2022, p. 2)
- "Outdoors, people looked at the screen 86 % of the time." (Rovira et al. 2020, p. 10). This is why Z-Day's street mode works by stops.
- "HauntKit checks your machine when Kiro starts: phone, ARCore, Chrome, Blender, GPU, and tells you which drawing-to-3D tiers you can run." ([M-001](milestones.md))

- "Kiro watches the AR session on the phone: it records the screen with telemetry and reads an 18-frame contact sheet; its first look found a real bug." ([M-008](milestones.md))
- "No windows over the scene: the whole interface lives in a bottom bar within thumb reach, 6 % of the screen at rest and at most 17 % with a menu open, measured on the phone." ([FN-010](field-notes.md), [M-009](milestones.md))
- "The phone caught what the desktop tests missed: an arrow pointing at off-screen content was itself off screen. Kiro saw it in the contact sheet, fixed it and re-measured it on the phone." ([FN-010](field-notes.md))

## Pending evidence

| Line                                                                                               | Backed by                      |
| -------------------------------------------------------------------------------------------------- | ------------------------------ |
| "Every app built on HauntKit tells you when tracking breaks, why, and what to do, out of the box." | T07 + phone test               |
| "A child's drawing becomes a zombie standing at your window, in seconds, on the phone."            | T12 measured time on the phone |
| "A dentistry student built an AR app without touching the kit."                                    | T29 `check-skeleton-untouched` |

## Possible taglines (to choose later)

- "The skeleton that already knows AR."
- "Bones for your AR app. Bring the haunting."
- "Scan, place, recover: solved once, for every app."

## Video moments to capture

1. A drawing photographed and becoming a zombie at a real window (T12, T22).
2. The tabletop map of the UNMSM area with the route lighting up (T21).
3. Covering the camera and the recovery strip explaining what to do (T07).
4. The beach horde on the San Miguel shoreline with arrows inland (T26).
5. The dentistry student talking to `ar-guide` in Spanish (T29).
6. Kiro's hook asking "test on the phone?" and the agent reading the live session (T04).

## Recordings kept

Phone screen videos in `sessions/<folder>/recording.mp4` (git-ignored, kept on the team's computer for the demo; never deleted). Each folder also holds the page samples and the telemetry.

| Folder                                                         | What it shows                                                                                | Field note |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------- |
| `2026-12-03T14-30-23-atenuar-la-c-mara-y-lugar-con-la-mesa`    | The camera dimmer darkening the room while the cube stays bright                             | FN-028     |
| `2026-12-03T17-45-31-marca-lejana-y-marca-en-una-pared`        | A mark on a plain wall; a far target offered behind that wall (the bug)                      | FN-030     |
| `2026-12-03T18-02-41-marca-lejana-otra-vez`                    | The same wall after the fix: no far target behind it                                         | FN-030     |
| `2026-12-03T21-07-22-fantasma-carga-y-nivel-de-detalle`        | The ghost at its real size, facing the person; the edge arrow "Fantasma"                     | FN-031     |
| `2026-12-03T22-42-50-universidad-1-superficies-correcciones-y` | A large courtyard: marks, a far target at 4 m, the recovery strip, the dimmer                | FN-032     |
| `2026-12-03T22-53-26-universidad-2-guardar-un-lugar-con-marca` | A place saved from door-frame corners; a floor answer that hides five floors (the bug, 2:32) | FN-032     |
| `2026-12-03T23-27-43-universidad-3-volver-al-lugar-guardado`   | Returning to the place: "Casi coinciden", "Usar igual", ±55 cm, the five marks back          | FN-032     |
| `2026-12-03T12-37-23-superficies-sentado-pregunta-y-reubicar`  | Seated start ("¿Suelo?"), the second question, "Reubicar" without a crash                    | FN-024     |
| `2026-12-03T13-47-14-cubo-sobre-el-suelo-real-y-lugar-con-la`  | The support check keeping the cube on the real floor                                         | FN-026     |
| `2026-12-04T02-51-44-orientaci-n-1-app-vertical-girada-en-la`  | The gear's column, the dimmer at 35 %, "Mano izquierda"; the phone turned while AR stays put | FN-033     |
| `2026-12-04T02-57-15-orientaci-n-2-app-horizontal-con-la-colu` | A landscape session: the side column, the Marcas level, the settings beside the bar          | FN-033     |
| `2026-12-04T09-24-52-t11-multitudes-de-fantasmas`              | A ring of 16 floating ghosts on the floor, then a swaying group; walking around them         | FN-034     |
| `2026-12-04T11-28-05-t12-tu-dibujo-en-3d-y-en-ar`              | A child's drawing of a cat, life-size on the floor, the person walking around it             | FN-035     |
| `2026-12-04T15-06-19-demo-z-day-drill-paso-a-paso`             | Z-Day Drill's step cards over the room (unsafe, safe, route), marks and the gold route rings | FN-036     |
