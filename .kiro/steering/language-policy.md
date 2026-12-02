---
inclusion: always
---

# Language and provenance policy

## Languages

- **Everything written to the repository is in English**: code, identifiers, file and folder names, comments, docs, steering, specs, skills, hooks, commit messages.
- **Chat replies go in the user's language.** This team writes in Spanish; reply in Spanish unless the user switches.
- **The `ar-guide` agent** talks to each user in that user's language, but anything it writes to files follows the English rule (except the app strings below).
- **App strings** shown to end users live in i18n files with at least English (`en`, the default, for international judges) and Spanish (`es`). Never hard-code visible text in components. Keys are English identifiers.

## Provenance

- This repository is new work built with Kiro. Do not copy code or documents from outside the repository.
- Cite external knowledge only through public sources (paper DOI with page, official documentation URL) recorded in `docs/logbook/sources.md`.
- Project files must not mention earlier private experiments, rehearsals or local folders outside the workspace. `npm run check:refs` enforces this with an untracked local list (`.kiro/local/denylist.txt`).
- Never read or print `.env` files or secrets.

## Evidence wording

Mark claims in docs and the logbook as **measured** (we measured it, with the number), **verified** (we ran it and saw it work) or **not verified** (from docs or reasoning only). Do not inflate.
