# ADR-010: Tools run on Node type stripping; TypeScript pinned to 6.0

## Status

Accepted. 2026-12-02. Task: T01.

## Context

The doctor must run on a fresh clone, before `npm install`, from a hook at session start, in whatever shell Kiro uses on Windows, macOS or Linux. On the team's Windows machine PowerShell blocks `npm.ps1` (execution policy), while `node.exe` always runs (**verified** 2026-12-02).

The newest TypeScript on npm is 7.0.2 (the native compiler), but typescript-eslint 8.74 declares `typescript >=4.8.4 <6.1.0` (**verified** on the npm registry, 2026-12-02).

## Options

1. Compile tools to JavaScript in a build step.
2. Run tools through `tsx` (a dependency, so not available before install).
3. **Write tools in erasable TypeScript and run them with Node's built-in type stripping** (`node --experimental-strip-types`, Node >= 22.6), relative imports with `.ts` extensions, `erasableSyntaxOnly` in tsconfig so the compiler rejects syntax Node cannot strip.

## Decision

Option 3 for tools and scripts, and TypeScript 6.0.3 for type checking and linting. Apps and packages still go through Vite for the browser.

## Consequences

- The SessionStart hook calls `node ... skeleton/tools/doctor/src/cli.ts --brief` directly; no npm, no shell policy issues.
- No enums, namespaces or parameter properties anywhere (they are not erasable); the compiler enforces it.
- When typescript-eslint supports TypeScript 7, the pin can move; record it in the journal.

## Sources

- Node.js documentation, "Modules: TypeScript" (type stripping): https://nodejs.org/api/typescript.html
- npm registry metadata for `typescript` and `typescript-eslint`, read 2026-12-02.
