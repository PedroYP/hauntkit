# Milestones and innovations

Each item links to its evidence. Status labels: measured, verified, not verified.

## M-001 · An environment doctor that knows what your machine can do

The kit starts every Kiro session with a report of the phone over USB (model, Android, ARCore and Chrome versions), ffmpeg, Blender and an NVIDIA GPU, and turns it into capability tiers: whether phone testing is ready, and which drawing-to-3D tiers (browser, Blender, GPU) this machine can run. It runs with plain Node before `npm install`, so a new clone gets useful advice immediately.

- **Evidence:** verified on 2026-12-02 ([FN-001](field-notes.md#fn-001--device-and-workstation-inventory)); 26 unit and property tests in `skeleton/tools/doctor/src/*.test.ts`.

## M-002 · Citations checked against the papers, not against memory

All 14 DOIs in [sources.md](sources.md) were resolved through Crossref, and the numbers quoted from the nine core papers were checked against their full text with page numbers before being written down. Where that was not possible, the entry says **not verified**.

- **Evidence:** verified on 2026-12-02 (journal entry T01).

## M-003 · A provenance guard that does not leak what it guards

`npm run check:refs` and `npm run logbook:check` fail if any tracked file matches a forbidden pattern. The patterns live in an untracked local file, so the repository never contains the names it protects.

- **Evidence:** verified (17 patterns, 0 matches, 2026-12-02); tests in `scripts/lib/logbook.test.ts`.
