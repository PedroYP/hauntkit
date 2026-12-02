# ADR-008: MIT for code; each asset and dataset declares its own license

## Status

Accepted. 2026-12-02. Task: T01.

## Context

The hackathon requires a visible open-source license. A template should be as easy to reuse as possible. The repository will also contain OpenStreetMap extracts (ODbL 1.0) and 3D assets from several origins (our own generated models, possibly CC0 or CC BY models, dental models with their own terms).

## Options

1. MIT for everything.
2. Apache-2.0 (explicit patent grant, longer notice requirements).
3. **MIT for code; assets and data carry their license in their own metadata.**

## Decision

Option 3. MIT is the shortest permissive license and matches three.js. Data and assets cannot be relicensed by us, so each `asset.json` records `provenance.license` and output terms, and every OSM-derived file keeps the attribution "© OpenStreetMap contributors, ODbL 1.0".

## Consequences

- The asset validator refuses assets without a license field.
- The README lists the license families in use.
- Generated models made locally from our own drawings are ours; no provider terms apply.

## Sources

- MIT License text: https://opensource.org/license/mit
- OpenStreetMap copyright and license: https://www.openstreetmap.org/copyright
