# ADR-021: Depth checks the surface under placed content

## Status

Accepted. 2026-12-03. Tasks: T09 follow-up (viewer-depth 3.4). Supersedes the second part of ADR-020.

## Context

On the team's sunlit glossy floor, the platform's floor plane was not a reliable height.

- **FN-024:** the floor plane sank 22 cm in 40 s after a mirror image of the floor appeared below it. A cube anchored to the plane sank into the floor. ADR-020 then anchored content in the session's world and kept stable surfaces from sinking.
- **FN-025, first session:** the floor plane rose 10 cm after placement, from −0.99 to −0.89 m. The cube, anchored at the first height, stayed 10 cm under the real floor, and depth hid it completely for 9 s.
- **FN-025, second session:**
  - The platform reported floor planes between −0.87 and −1.48 m in one minute.
  - The no-sinking rule kept one plane at a brief high report (−1.02 m) while the platform went back to about −1.3 m. That plane then read "Mesa · 30 cm".
  - The floor memory jumped by 36 cm.
- **Depth agreed with the real floor both times:**
  - In FN-024 it hid the sunk cube inside the floor.
  - In FN-025 it hid the cube left at the plane's first height, and that cube appeared again only when the floor memory reached −0.89 m.
  - These are two cases on one floor, so depth being right in general is **not verified**.

## Options

1. **Keep the no-sinking rule:** wrong whenever the platform's error is upward (FN-025).
2. **Go back to plane anchors:** wrong whenever the plane sinks (FN-024).
3. **A temporal median of each plane's height:** this smooths brief jumps, but it follows a lasting drift such as FN-024's 40 s sinking.
4. **Depth checks the support** (chosen): around placed content, the median height of many depth points confirmed three times decides where the content's base is, and, on the floor, where the floor is.

## Decision

Option 4, with ADR-020's session anchors kept.

- The no-sinking rule is withdrawn.
- The depth module measures the support every 500 ms and confirms it after three agreeing measurements.
- `ctx.confirmSupport` moves the content onto the confirmed height (announced) when it is 3 cm or more away.
- When the content rests on the floor, the floor memory becomes a floor measured by depth, which planes do not move.

## Consequences

- **On phones with depth**, the content's height and the floor follow what occlusion also uses, so content is no longer hidden inside a floor it appears to stand on.
- **On phones without depth**, nothing changes: placement relies on the plane's height at placement, and its errors remain. This is a documented limit.
- **Some gaps remain:**
  - While scanning, depth is off (TR-17), so floor labels before placement still come from planes.
  - A table's height is checked only when content rests on it, and then only the content moves.
- **How we would know this is wrong:** a phone session in which depth's support height differs from a measured real height (tape) by more than 3 cm, or in which content moves away from a correct position.

## Sources

- FN-024, FN-025; TR-19; viewer-depth requirement 3.4.
- WebXR Depth Sensing Module and ARCore Depth API: `docs/logbook/sources.md`, section 4.
