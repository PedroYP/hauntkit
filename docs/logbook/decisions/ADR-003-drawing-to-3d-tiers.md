# ADR-003: Drawing to 3D in three local tiers, with Kiro models as interpreters

## Status

Accepted. 2026-12-02. Tasks: T12 to T16.

## Context

Z-Day Drill's zombies must come from drawings, for free and locally. The team has this laptop (Blender 5.3, no NVIDIA GPU; **verified** by the doctor) and a teammate's laptop with an RTX 4060 Laptop GPU (8 GB VRAM) and Blender (**not verified** yet). Kiro's language models can see images and reason about them, but they do not output meshes. Judges must be able to use the drawing feature without keys.

Local image-to-3D models need GPUs: Hunyuan3D 2.0 states about 6 GB of VRAM for shape and 16 GB for shape plus texture, with a low-VRAM mode and a multi-view variant (2mv). Its community license excludes the EU, the UK and South Korea, so the kit must not redistribute weights.

## Options

1. A paid provider API (Tripo, Meshy, Rodin): best quality, but keys, cost, ownership terms that vary by plan, and judges cannot run it.
2. Browser-only inflation: instant and free, but a "plush" look and no skeleton.
3. **Three tiers selected by the doctor:** (a) instant inflation in the browser, (b) Studio on CPU with part-aware inflation, a visual hull from 2 to 4 views and Blender for rigging and clips, (c) Studio with a local GPU shape model when at least about 6 GB of VRAM is present. Texture is always projected from the user's own drawings. Kiro's most capable model interprets the drawing (class, parts, flat parts, joints) and reviews renders against the drawing; deterministic checks and a human in the Studio page have the last word.

## Decision

Option 3. It is free, local, owned by the team, adapts to the machine, and uses AI where it is strong (perception and judgement) instead of where it cannot be checked (exact geometry). Projecting texture from the drawings keeps the child's drawing recognisable even when the shape comes from a generative model.

## Consequences

- One geometry core in TypeScript runs in the browser and in Node; Python only inside Blender and for the optional GPU server.
- The candidate chain is GPU, then visual hull, then inflation; the best candidate wins on silhouette IoU against every view, dimensions, triangle budget and the validator, then Kiro's review, then human approval.
- Photo of a person or an animal to 3D stays out of v1: without a generative model, local geometry would be poor.
- Hunyuan3D license notes go into the skill and the logbook; weights are downloaded by the user, never committed.

## Sources

- Igarashi, Matsuoka, Tanaka 1999, Teddy, SIGGRAPH, https://doi.org/10.1145/311535.311602 (inflation from a sketched silhouette).
- Dvorožňák et al. 2020, Monster Mash, ACM TOG 39(6), https://doi.org/10.1145/3414685.3417805 (single-view inflation plus animation).
- Smith et al. 2023, A Method for Animating Children's Drawings of the Human Figure, ACM TOG 42(3), https://doi.org/10.1145/3592788 (joint detection on amateur drawings; code and weights MIT).
- Tencent Hunyuan3D 2.0 repository (VRAM figures, `low_vram_mode`, `api_server.py`): https://github.com/Tencent-Hunyuan/Hunyuan3D-2, read 2026-12-02.
