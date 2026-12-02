---
inclusion: fileMatch
fileMatchPattern: 'docs/logbook/**'
---

# Writing the logbook

The logbook (`docs/logbook/`) is the project's memory and part of what judges read. It is written during the work, not at the end.

## Files and what goes where

| File                        | Content                                                                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `journal.md`                | Chronological entries. Heading: `## YYYY-MM-DD · T<NN> · Title` (or `· Planning ·` for cross-cutting work). Sections: what was done, decisions, findings, numbers, next. Must contain a line starting with `**Evidence:**`. |
| `decisions/ADR-NNN-slug.md` | One decision each, from `TEMPLATE.md`: Status, Context, Options, Decision, Consequences, Sources. Numbers are contiguous.                                                                                                   |
| `sources.md`                | Annotated bibliography: each source with what we took from it and where it is applied (rule ID or module).                                                                                                                  |
| `ux-synthesis.md`           | HauntKit's model of a universal AR interface: principles, patterns, argument, limits. Narrative; links to `skeleton/docs/design-rules.md`, never duplicates it.                                                             |
| `field-notes.md`            | Our own measurements on the phone and on site, with IDs `FN-NNN`, date, device, conditions, number.                                                                                                                         |
| `milestones.md`             | Achievements and innovations, each with its evidence link.                                                                                                                                                                  |
| `kiro-usage.md`             | How and why each Kiro feature was used, with concrete examples and file links.                                                                                                                                              |
| `pitch-material.md`         | Lines, numbers and moments for the video and the Devpost text. Only claims already backed elsewhere in the logbook.                                                                                                         |

## Rules

- Mark claims: **measured** (with the number), **verified** (we ran it), **not verified** (docs or reasoning).
- Write for a reader with no prior context: name things before referring to them.
- Do not mention earlier private experiments or local folders outside the workspace.
- Cite papers with DOI and page; documentation with URL and the date it was read.
- After editing, run `npm run logbook:check`.
