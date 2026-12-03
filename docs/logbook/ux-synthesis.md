# Toward a universal handheld AR interface: the HauntKit model

**Status:** draft from planning (2026-12-02). Each principle is turned into rules with IDs, enforcement and tests in [skeleton/docs/design-rules.md](../../skeleton/docs/design-rules.md) as the viewer is built (T05 to T09), and this synthesis is consolidated with field evidence in T30.

## The problem

Graphical interfaces have stable, widely taught heuristics (Mandel's three golden rules, Nielsen's ten heuristics, Shneiderman's eight rules). Handheld AR does not yet have one accepted equivalent. What exists is scattered: academic heuristic sets (Endsley et al. 2017; Ko et al. 2013; Labrie and Cheng 2020), a recently validated checklist (the Derby Dozen, 12 heuristics and 109 items, Derby et al. 2025, pp. 1 and 6), platform guidelines (ARCore, Apple HIG) and accessibility requirements (W3C XAUR).

Practice lags behind even that. In an audit of 52 commercial handheld AR apps, only 6 gave clear feedback for interactions or tracking events, only 13 gave real-time corrective feedback, and none adapted its interface for one-handed use (Jibon et al. 2025, p. 5).

So every new AR app re-solves the same problems, usually badly. HauntKit's answer is to put the solutions in the viewer, so an app inherits them by default and has to work to break them.

## Why the classic rules are not enough

In a 2D app the screen shows the interface. In handheld AR **the screen is the scene**: every pixel of interface hides the real world or the content. Three things change:

1. **The system's understanding of the world is uncertain and changes over time.** Phones drift. Mean drift after walking away and returning ranged from 3.4 cm to 25.1 cm across phones, and position errors above 10 cm appeared even on the best-performing ones (Scargill et al. 2022, pp. 1–2). The interface has to show what the system believes and let people correct it.
2. **Errors look like intentions.** People read tracking-induced misplacement of AR arrows as deliberate instructions (Mulloni et al. 2012, p. 2). Silent corrections are therefore misleading, not neutral.
3. **The body is part of the interface.** One hand holds the phone, the other interacts. People change their grip to stabilise tracking (Mulloni et al. 2012, p. 3) and look at the screen most of the time outdoors: 86 % in one study (Rovira et al. 2020, p. 10).

## The model: seven principles

### P1. The session has explicit stages, and the viewer owns them

Preview, then scanning, then experience. While scanning, only scanning is on screen: surface map, coaching and the reticle. The app's own controls appear once something is placed. This puts setup (the Derby Dozen's "Unboxing & Set-up", the category experts found most useful, Derby et al. 2025, p. 3) in the kit instead of in each app.

### P2. Three channels and no windows

All interface goes through three channels:

- a bottom contextual bar whose levels replace each other (breadcrumbs, a fixed back control, one line of guidance);
- one-line gesture hints;
- a recovery strip.

Nothing floats over the scene. The bar sits within thumb reach, which addresses the one-handed gap directly (Jibon et al. 2025, p. 5). Mandel's "reduce memory load" becomes: show the current value on the button, and give one line of guidance instead of paragraphs.

T05 turned this principle into rules UI-01 to UI-05 and UI-08 to UI-10 (ADR-015). On the phone the bar took 6.4 % of the screen at rest and at most 17 % with a level open (FN-010). The same session showed why measurements must come from the device: the phone's system font is wider than the desktop's, so a Spanish label that passed on the desktop pushed a button off the row. Arrows for content out of view are the one element allowed outside the bar, because their job is to point into the scene. The same session found one of them off screen at the right edge; it is fixed and now covered by a test.

### P3. Show what the system understood, and let people correct it

Detected surfaces are visible, labelled with type and height, and correctable with one tap. The reticle shows which plane it captured. Surfaces become usable only after they have been stable for several updates and are retired after they go unseen, unless in use. This follows SnapToReality, where constraints needed five frames and were removed after one unseen second unless in use (Nuernberger et al. 2016, p. 3), and where snapping to visible structure cut placement time from 11.36 s to 4.45 s (pp. 8–9). A person's correction outranks detection.

Showing doubt also means not guessing out loud. When the viewer cannot tell the floor from a table, it says "Floor or table?" instead of "Table?". A person reads a label on the floor as a claim about the floor, and then asks how a floor can be 80 cm high (FN-022). What was understood can be reopened at any time, over the placed content (TR-18), because people notice mistakes after placing, not before.

### P4. Nothing in silence

Tracking has explicit states. Each loss shows a probable cause and one concrete action, and waits always have both an automatic and a manual exit. Any correction of placed content above a threshold is animated and announced with its size. This is the feedback that 46 of 52 audited apps did not give (Jibon et al. 2025, p. 5).

### P5. Design for error, not for the ideal case

Drift and relocalisation are budgeted, not denied. Content that must "be somewhere" is designed as zones larger than the expected drift. Outdoors, where GPS and compass error dominate, interaction happens at stops instead of while walking (ADR-006). Depth is treated as noisy samples, never as surfaces for resting contact (Du et al. 2020, p. 8).

### P6. Capability honesty

The viewer resolves what the device can do once and degrades per capability, telling the user why: for example, "AR is not available in this browser; here is the 3D view" (ADR-002). Two lenses evaluate the result: comprehensibility and manipulability, which HARUS separates (Santos et al. 2015, p. 1).

### P7. People stay in control, and only the irreversible is confirmed

Back always cancels without loss, and anything that destroys work asks first. Reversible actions never ask: confirming everything teaches people to accept without reading. The one exception asks about a likely mistake, not about a loss: an answer that contradicts the measured heights, such as a floor with a real surface 80 cm below it (TR-04). In the viewer a confirmation is itself a level of the bar, so it never covers the room (UI-06). Settings that change how the scene looks with one tap, such as the camera dimmer, are pinned at the bar's end with their value as their label, and they never dim the room while the person scans, walks or recovers (UI-11). Privacy and accessibility are defaults: camera frames stay on the phone, there are captions, controls are at least 44 px with icon and text, and motion can be reduced. These are among the areas Jibon et al. (2025, pp. 1–2) found underrepresented in guidelines and practice.

## Limits we state up front

- Phone WebXR has no persistent anchors and no geospatial anchoring. It also gives no semantic labels on ARCore phones; the plane detection module allows them and the viewer uses them where a platform fills them (skeleton/docs/sensors.md). The model compensates with user correction, realignment and stops, but does not remove the limits.
- The Derby Dozen's inter-rater reliability, while better than its control, was modest (for example α ≈ 0.45 to 0.48 on two app/device pairs, Derby et al. 2025, p. 5). Heuristic scores will be reported with that caveat.
- Several thresholds in the rules are field lessons from one phone. They are labelled as such and should be re-measured on other devices.
