# Sources

Annotated bibliography. Each entry says what HauntKit took from the source and where it is applied. DOIs were checked against Crossref on 2026-12-02; page numbers refer to the published PDF and were checked against the full text unless marked **not verified**.

Rule IDs (`UI-…`, and from later tasks `TR-…` and `SF-…`) refer to [skeleton/docs/design-rules.md](../../skeleton/docs/design-rules.md).

## 1. Handheld AR design and evaluation

### Jibon, Truong, Milky, Drysdale, Woodward (2025)

_Synthesizing Evidence-Based AR Design Recommendations and Identifying Gaps in Practice._ VRST '25, pp. 1–11. https://doi.org/10.1145/3756884.3766012

- Method: 175 recommendations from 27 papers (p. 3), grouped into 96 guidelines under 17 themes, then checked against 52 commercial handheld AR apps (p. 2).
- Findings we design against (p. 5): only 6 of 52 apps (11.54 %) gave clear visual and auditory feedback for interactions or tracking events; only 13 (25 %) gave real-time feedback on whether the user was doing the task correctly; none optimised the interface for one-handed use. Only 38.46 % (n = 20) had any onboarding beyond basic instructions (p. 6). Privacy, safety, collaboration and accessibility are underrepresented in guidelines and practice (pp. 1–2).
- **Applied:** the viewer ships tracking feedback, corrective guidance, a thumb-reachable bottom bar, onboarding and permission explanations as defaults, so every app built on it closes these gaps without extra work. Rules UI-01 (one-hand reach: the bottom bar) and UI-05 (feedback in one predictable line); tracking and corrective feedback follow as `TR-` rules in tasks 6 and 7.

### Derby, Aros, Chaparro (2025)

_The validation of a heuristic toolkit for augmented reality: the Derby Dozen._ Frontiers in Virtual Reality. https://doi.org/10.3389/frvir.2025.1700915

- 12 heuristics and 109 checklist items in an auto-scored spreadsheet (pp. 1, 6). Experts found Unboxing & Set-up, Cognitive Overload and User Interaction the most useful (p. 3).
- Inter-rater reliability (Krippendorff's alpha) was higher than the control checklist but still modest, for example α = 0.4457 vs 0.072 and α = 0.4774 vs 0.1811 on two app/device pairs (p. 5).
- The 12 heuristics are the 11 categories of the 2022 checklist (p. 2: Unboxing & Set-up, Help & Documentation, Cognitive Overload, Integration of Physical & Virtual Worlds, Consistency & Standards, Collaboration, Comfort, Feedback, User Interaction, Recognition Rather than Recall, Device Maintainability) plus Privacy, added after the expert review (p. 3).
- **Applied:** every rule in `design-rules.md` names its Derby Dozen heuristic; evaluation (T30) uses two independent evaluators and reports agreement honestly.

### Santos, Polvi, Taketomi, Yamamoto, Sandor, Kato (2015)

_Toward Standard Usability Questionnaires for Handheld Augmented Reality._ IEEE Computer Graphics and Applications 35(5), pp. 66–75. https://doi.org/10.1109/MCG.2015.94

- HARUS has two sub-scales: comprehensibility (understanding what the system shows) and manipulability (handling the device while doing the task) (p. 1 of the authors' manuscript).
- **Applied:** user tests (T30) report both sub-scales separately; a Spanish translation is declared as a local adaptation.

### Mulloni et al. (2012)

_Experiences with the Impact of Tracking Technology in Mobile Augmented Reality Evaluations._ MobileHCI 2012 workshop paper. https://www.hci.otago.ac.nz/papers/MulloniMobileHCI2012.pdf (no DOI found in Crossref)

- Participants read tracking-induced misplacement of AR arrows as intentional instructions (p. 2).
- 16 participants, 267 tracking errors lasting 9 % of AR time, median 1.8 s; errors per level kept decreasing after a training phase (Kendall's τ = −0.82), and people changed how they held the phone to stabilise tracking (p. 3).
- **Applied:** nothing moves in silence (TR-10: a move above 5 cm is announced with its size); app controls step aside while tracking is lost (UI-08); the recovery strip waits 0.9 s, half the median error, so short losses pass quietly (TR-08); content is hidden while its position is not trusted (TR-09, ADR-017); first-session tests run without a tutor and note grip changes.

### Rovira, Fatah gen Schieck, Blume, Julier (2020)

_Guidance and surroundings awareness in outdoor handheld augmented reality._ PLOS ONE 15(3): e0230518. https://doi.org/10.1371/journal.pone.0230518

- Compared a map, an image preview of the next point and an arrow; their usefulness depended on distance and GPS accuracy (p. 1). Participants looked at the screen 86 ± 7.8 % of the time, and no aid could be shown to make the app safer (p. 10).
- Results: the semi-transparent image preview cut the time to find the points (ANOVA F(1, 36) = 26.904, p < 0.0001, partial η² = 0.427); the arrow had no significant effect (F(1, 36) = 0.326, p = 0.572).
- **Applied:** street mode by stops (ADR-006). A reference image in the recovery strip was considered and not built (ADR-017, no camera access for now); a reference photo for saved places is proposed in ADR-023.

### Labrie, Cheng (2020)

_Adapting Usability Heuristics to the Context of Mobile Augmented Reality._ arXiv:2008.03174. https://arxiv.org/abs/2008.03174

- Nielsen's heuristics adapted to mobile AR: warn about dark or reflective surfaces, real scale fixed to surfaces, height as a separate control, short surface-detection tutorial. **Not verified** against the full text yet.

### Endsley, Sprehn, Brill, et al. (2017)

_Augmented Reality Design Heuristics: Designing for Dynamic Interactions._ Proceedings of the HFES Annual Meeting 61(1), pp. 2100–2104. https://doi.org/10.1177/1541931213602007

- Nine high-level AR heuristics synthesised from design statements (summarised by Jibon et al. 2025, p. 2).

### Ko, Chang, Ji (2013)

_Usability Principles for Augmented Reality Applications in a Smartphone Environment._ International Journal of Human-Computer Interaction 29(8), pp. 501–515. https://doi.org/10.1080/10447318.2012.722466

### Gabbard, Swan, Hix, et al. (2007)

_Active Text Drawing Styles for Outdoor Augmented Reality: A User-Based Study and Design Implications._ IEEE Virtual Reality 2007, pp. 35–42. https://doi.org/10.1109/VR.2007.352461

- Text legibility over real backgrounds depends on the drawing style. **Applied:** critical text sits on solid, high-contrast panels (UI-04).

## 2. Tracking stability and spatial alignment

### Scargill, Premsankar, Chen, Gorlatova (2022)

_Here To Stay: A Quantitative Comparison of Virtual Object Stability in Markerless Mobile AR._ CPHS 2022, pp. 24–29. https://doi.org/10.1109/CPHS56133.2022.9804545

- Position errors above 10 cm even on the best-performing smartphones (p. 1). Mean drift after walking away and returning ranged from 3.4 cm (Nokia 7.1, ARCore 1.23) to 25.1 cm (iPhone 11, ARKit 4) (p. 2). The most demanding action gave more than 8 cm of mean drift on all phones but one (Nokia 7.1: 12.6 cm) (p. 4). After a pause and after placing the phone down, the Nokia drifted 16.2 cm and 31.1 cm (p. 4). Mean relocalisation after a pause was 1.0–1.4 s on ARCore and 2.0–3.2 s on ARKit (p. 5).
- **Applied:** a drift budget (content is designed as zones, not points), drift measured per action in field notes, the 0.9 s strip delay under ARCore's relocalisation time (TR-08), and the "Is it where it was?" question after a loss of 9 s (TR-09).

### Slocum, Ran, Chen (2021)

_RealityCheck: A Tool to Evaluate Spatial Inconsistency in Augmented Reality._ IEEE ISM 2021. PDF: https://www.cs.ucr.edu/~jiasi/pub/RealityCheck_ism21.pdf (DOI **not verified**: Crossref lookup rate-limited)

- Measures drift against a printed reference: 1.5 cm mean error indoors (median 1.36 cm, 90 % within 2.5 cm) and 4.6 cm outdoors, over 22 trials (pp. 1, 2, 5).
- **Applied:** the stability test uses a printed target; field notes record tracking loss and visible drift separately.

### Nuernberger, Ofek, Benko, Wilson (2016)

_SnapToReality: Aligning Augmented Reality to the Real World._ CHI 2016, pp. 1233–1244. https://doi.org/10.1145/2858036.2858250

- Constraints are used only after being seen in at least five frames (p. 3) and are removed after one second unseen, unless currently in use (p. 3). Snapping cut the time to position and orient content from 11.36 s to 4.45 s on average (pp. 8–9). Virtual objects were rendered about 5 cm towards the viewer to avoid occlusion artefacts (p. 5).
- **Applied:** surfaces become usable after five updates and are forgotten when unseen unless in use (TR-01); the reticle and the bar show which surface was captured, and content snaps to its height (TR-03, TR-07); occlusion bias towards the camera (T08).

### Casiez, Roussel, Vogel (2012)

_1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems._ CHI '12, pp. 2527–2530. https://doi.org/10.1145/2207676.2208639 (DOI checked against Crossref on 2026-12-02; the full text was not read here, so the algorithm is implemented as commonly described and the parameter values are ours: **not verified** against the paper's pages).

- A first-order low-pass filter whose cutoff frequency grows with the estimated speed: little jitter at rest, little lag in motion.
- **Applied:** the reticle position (TR-06), in `skeleton/packages/viewer/src/filters/one-euro.ts`, with property S9 (no overshoot).

### Du, Turner, Dzitsiuk, et al. (2020)

_DepthLab: Real-time 3D Interaction with Depth Maps for Mobile Augmented Reality._ UIST 2020, pp. 829–843. https://doi.org/10.1145/3379337.3415881

- Organises 39 geometry-aware AR features by depth representation: point depth, surfaces, dense depth (p. 2). Normal estimation averages over a ring neighbourhood and culls outliers (Algorithm 1, p. 6). "Depth maps do not represent surfaces, but rather point samples of distances" and are unsuitable for collision normals from arbitrary directions (p. 8).
- **Applied:** the depth module exposes operations per developer task (distance, point and normal under a screen point, and occlusion); normals use a ring of neighbours with outliers removed (TR-16); resting contact uses analytic planes, never raw depth, and near the floor the plane wins over depth (TR-15).

### Bae, Agarwala, Durand (2010)

_Computational Rephotography._ ACM Transactions on Graphics 29(3), article 24. https://doi.org/10.1145/1805964.1805968

- Guides a person back to the viewpoint of a reference photo with computed arrows rather than by matching an overlay by eye.
- **Applied:** ADR-023 (a reference photo helps find a saved place; precision comes from the aligner, not from matching a ghost image).

## 3. Classic interface heuristics

- Mandel, T. (1997). _The Elements of User Interface Design._ Wiley. Three golden rules: place users in control, reduce memory load, make the interface consistent.
- Nielsen, J. (1994). Enhancing the explanatory power of usability heuristics. CHI '94. https://doi.org/10.1145/191666.191729 (**not verified** in Crossref yet). Ten heuristics: https://www.nngroup.com/articles/ten-usability-heuristics/
- Shneiderman, B., et al. _Designing the User Interface_, eight golden rules: https://www.cs.umd.edu/users/ben/goldenrules.html
- **Applied:** Nielsen 3 and 6 with Shneiderman's "reduce short-term memory load" in UI-02 (levels with breadcrumbs, values in labels); Nielsen 5 with "permit easy reversal of actions" in UI-06 (confirm only what cannot be undone).

## 4. Platform guidelines and standards

- Google ARCore design guidelines: https://developers.google.com/ar/design (environment, user movement, safety and comfort, UI, realism, placement).
- Apple Human Interface Guidelines, Augmented reality: https://developer.apple.com/design/human-interface-guidelines/augmented-reality
- W3C, XR Accessibility User Requirements (XAUR): https://www.w3.org/TR/xaur/
- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/ (read 2026-12-02). Success criteria 2.5.5 Target Size (Enhanced), 1.4.1 Use of Color and 2.3.3 Animation from Interactions in UI-07; 4.1.3 Status Messages in UI-05.
- WebXR Plane Detection Module (Immersive Web editor's draft): https://immersive-web.github.io/plane-detection/ (read 2026-12-02). The plane space's origin tracks the plane's centre, its Y axis is the normal, the polygon lies on y = 0, and `orientation` is `horizontal`, `vertical` or null. Read again 2026-12-03: `semanticLabel` is null or empty without semantic information, with values from a registry (`floor`, `table`, `wall`…), and `detectedPlanes` holds every plane still tracked. **Applied:** `PlaneObservation` in `skeleton/packages/viewer/src/surfaces/observation.ts` and the WebXR adapter (T06); `SEMANTIC_KINDS` in `surfaces/classify.ts` (TR-03, FN-022).
- Chrome 147 beta: https://developer.chrome.com/blog/chrome-147-beta (read 2026-12-03). Ships the WebXR Plane Detection API. **Applied:** `skeleton/docs/sensors.md` (phones on older Chrome get placement without surface names).
- WebXR Raw Camera Access Module: https://immersive-web.github.io/raw-camera-access/ (read 2026-12-03). The camera image is available only inside an animation frame; section 5 calls it the WebXR capability with the highest privacy implications and asks apps not to request `camera-access` if other means suffice. **Applied:** ADR-019 (not requested).
- Chrome for Developers, Generic Sensor API: https://developer.chrome.com/docs/capabilities/web-apis/generic-sensor (read 2026-12-03). Motion classes (`Accelerometer`, `Gyroscope`, `LinearAccelerationSensor`, `GravitySensor`, both orientation sensors) are available; `Magnetometer` and `AmbientLightSensor` sit behind a Chromium flag; readings reach only a visible page. **Applied:** `sensorSupport` and `orientationKind` in `platform/device.ts`; ADR-019.
- W3C, WebXR DOM Overlays Module Level 1: https://www.w3.org/TR/webxr-dom-overlays-1/ (read 2026-12-02). Section 2.1: cancelling `beforexrselect` suppresses `selectstart`, `selectend` and `select`; DOM events such as `pointerdown` can arrive before or after it. **Applied:** UI-10 cancels the event and adds a 700 ms guard for the other order.
- Nielsen Norman Group, AR UX guidelines: https://www.nngroup.com/articles/ar-ux-guidelines/
- WebXR Raw Camera Access Module: https://immersive-web.github.io/raw-camera-access/ (read 2026-12-03). The camera image exists only inside the animation frame; section 5 asks apps not to request it if other means suffice. A known Chrome 147+ crash with camera access and projection layers on Android: https://github.com/mrdoob/three.js/issues/33404 (read 2026-12-03). **Applied:** ADR-019, ADR-023.
- MDN, BarcodeDetector: https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector (read 2026-12-03); Chrome for Developers, Shape Detection API: https://developer.chrome.com/docs/capabilities/shape-detection (barcode detection shipped in Chrome 83). Returns the decoded value and the four corners in image coordinates. **Applied:** ADR-023 (proposed card detection).
- Hoober, S. (2013). _How Do Users Really Hold Mobile Devices?_ UXmatters. https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php (read 2026-12-03). 1,333 observations; of the people touching the screen, 49 % used one hand (67 % of them the right thumb, 33 % the left), 36 % cradled the phone and 15 % used both hands; grips change every few seconds, so handedness cannot be assumed. **Applied:** UI-11 and ADR-022 (pinned controls in the bottom bar, never in a top corner).
- Google ARCore, `TrackingFailureReason`: https://developers.google.com/ar/reference/java/com/google/ar/core/TrackingFailureReason (read 2026-12-03). Five reasons with advice: bad state (no user action helps), camera unavailable (another app), excessive motion ("move the device more slowly"), insufficient features ("avoid blank walls and surfaces without detail"), insufficient light ("move to a more brightly lit area"; on Android 12 also a disabled camera). **Applied:** the causes and actions of the recovery strip (TR-08), inferred because WebXR does not pass them on.
- W3C, WebXR Device API: https://www.w3.org/TR/webxr/ (read 2026-12-03). `emulatedPosition` marks a position that is estimated; `visibilityState` `visible-blurred` means the imagery may be seen but is not the focus and input is not processed. **Applied:** an estimated pose is not trusted (TR-09); a session that is not visible gives the cause `hidden` (TR-08).
- WebXR Lighting Estimation Module (Immersive Web editor's draft): https://immersive-web.github.io/lighting-estimation/ (read 2026-12-03). `requestLightProbe`, `getLightEstimate`; `primaryLightIntensity` is RGB and all zero when there is no estimate; `primaryLightDirection` points towards the light; the first spherical harmonics term must be valid. **Applied:** TR-11 and `readLight` in the WebXR adapter.
- WebXR Depth Sensing Module (Immersive Web editor's draft): https://immersive-web.github.io/depth-sensing/ (read 2026-12-03). `cpu-optimized` and `gpu-optimized` usages; every implementation must support `luminance-alpha` (16-bit values); values times `rawValueToMeters`; 0 means invalid; depth is measured from the camera plane; `normDepthBufferFromNormView` maps view to buffer coordinates; `pauseDepthSensing()` and `resumeDepthSensing()`. **Applied:** `readDepth` and `setDepthActive` in the WebXR adapter; TR-14 to TR-17.
- Google ARCore, Depth API overview: https://developers.google.com/ar/develop/depth (read 2026-12-03). Depth from motion; valid only after the phone moves; most accurate from 0.5 to about 5 m; imprecise on surfaces with few features. Supported devices: https://developers.google.com/ar/devices (read 2026-12-03) lists the FN-001 phone (Redmi Note 11 Pro+ 5G) as supporting the Depth API. **Applied:** the 6 m range of TR-14 and the `waiting` state of TR-17.
- W3C, Screen Wake Lock API: https://www.w3.org/TR/screen-wake-lock/ (read 2026-12-03). A lock is released when the page is hidden, and the user agent may release it at any time (for example on low battery). **Applied:** TR-13 (the lock is requested again when the page becomes visible).
- W3C, Battery Status API: https://www.w3.org/TR/battery-status/ (read 2026-12-03); MDN, Compute Pressure API: https://developer.mozilla.org/en-US/docs/Web/API/Compute_Pressure_API (read 2026-12-03), states `nominal`, `fair`, `serious` (may be throttling), `critical`. **Applied:** the quality caps of TR-12. Both are feature-detected; on the FN-001 phone their availability is **not verified**.
- Google ARCore design guidelines, UI elements: https://developers.google.com/ar/design/interaction/ui (read 2026-12-04). Section "Landscape & portrait": support both modes where possible, otherwise pick the one best for the experience; think about button placement in each mode; rotate the UI and avoid cutting the camera feed. **Applied:** UI-13 and ADR-026 (the manifest's `orientation`, the side column in landscape).
- Chromium source, `components/webxr/android/java/src/org/chromium/components/webxr/XrImmersiveOverlay.java` and `ArOverlayDelegate.java`, main branch, https://github.com/chromium/chromium/tree/main/components/webxr/android/java/src/org/chromium/components/webxr (read 2026-12-04). When the AR surface is ready, Chrome locks the screen to the current orientation (`ArOverlayDelegate.getDesiredOrientation()` is undefined, mapped to `SCREEN_ORIENTATION_LOCKED`), because the WebXR frame transport cannot be resized. `canLockOrientation()` returns false during the session, and the previous orientation is restored when it ends. **Applied:** UI-13 and ADR-026 (turn the phone before the session starts). **Verified** on the FN-001 phone (FN-033).
- MDN, `ScreenOrientation.lock()`: https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock (read 2026-12-04). Locking is usually allowed only on mobile devices and in fullscreen. WHATWG Fullscreen API standard: https://fullscreen.spec.whatwg.org/ (read 2026-12-04). `requestFullscreen()` needs transient activation and consumes it. **Applied:** ADR-026 (the lock API was rejected before AR).
- Kiro documentation, `.kiroignore`: https://kiro.dev/docs/kiroignore (read 2026-12-03, through Kiro's documentation agent). The file sits at the workspace root or in a subfolder, which it then covers; the IDE reads the names in the setting "Agent Ignore Files". **Applied:** `docs/kiroignore.example`.

## 5. Drawing to 3D

### Igarashi, Matsuoka, Tanaka (1999)

_Teddy: A Sketching Interface for 3D Freeform Design._ SIGGRAPH '99, pp. 409–416. https://doi.org/10.1145/311535.311602 (inflating a closed silhouette into a rounded solid).

### Dvorožňák, Sýkora, Curtis, et al. (2020)

_Monster Mash: A Single-View Approach to Casual 3D Modeling and Animation._ ACM TOG 39(6), pp. 1–12. https://doi.org/10.1145/3414685.3417805

### Smith, Zheng, Li, Jain, Hodgins (2023)

_A Method for Animating Children's Drawings of the Human Figure._ ACM TOG 42(3), pp. 1–15. https://doi.org/10.1145/3592788 (figure detection and pose on amateur drawings; code and weights MIT, per the repository).

- Otsu, N. (1979). _A Threshold Selection Method from Gray-Level Histograms._ IEEE Transactions on Systems, Man, and Cybernetics 9(1), pp. 62–66. https://doi.org/10.1109/TSMC.1979.4310076 (**not verified** in Crossref). The threshold that maximises the variance between two classes of a histogram. **Applied:** `otsu` in `skeleton/packages/drawing/src/segment.ts` (DW-01).
- Sýkora, D., Kavan, L., Čadík, M., et al. (2014). _Ink-and-Ray: Bas-Relief Meshes for Adding Global Illumination Effects to Hand-Drawn Characters._ ACM TOG 33(2), article 16. https://doi.org/10.1145/2591011 (**not verified** in Crossref). Inflating a drawn region by solving a Poisson equation and taking a square root, for round cross-sections. **Applied:** `inflate` in `skeleton/packages/drawing/src/inflate.ts` (DW-02, ADR-028).

- Gibson, S. F. F. (1998). _Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary Segmented Data._ MICCAI 1998, LNCS 1496, pp. 888–898. https://doi.org/10.1007/BFb0056277 (**not verified** in Crossref). One vertex per cell the surface crosses, joined across crossed edges. **Applied:** `surfaceNets` in `skeleton/packages/drawing/src/hull.ts` (DW-06, ADR-029).
- Borgefors, G. (1986). _Distance Transformations in Digital Images._ CVGIP 34(3), pp. 344–371. https://doi.org/10.1016/S0734-189X(86)80047-0 (**not verified** in Crossref). The 3-4 chamfer distance in two passes. **Applied:** `signedDistance` in `hull.ts`.
- pngjs 7.0.0 (MIT) and jpeg-js 0.4.4 (BSD-3-Clause), npm registry, read 2026-12-04: PNG and JPEG in pure JavaScript. **Applied:** `skeleton/tools/cli/src/image-io.ts` (T13).

- Baran, I., Popović, J. (2007). _Automatic Rigging and Animation of 3D Characters._ ACM TOG 26(3), article 72. https://doi.org/10.1145/1276377.1276467 (**not verified** in Crossref). Skin weights by heat diffusion from the bones. **Applied:** ADR-030 (Blender's automatic weights, used by `rig_walk.py`).
- Blender manual, command line arguments: https://docs.blender.org/manual/en/latest/advanced/command_line/arguments.html (read 2026-12-04). `-b` runs without a window, `-P` runs a script, `--factory-startup` ignores the user's settings and add-ons, `--python-exit-code` makes a failing script fail the run. **Applied:** `animateDrawing` in `skeleton/tools/cli/src/animate.ts` (DW-08).

### Laurentini (1994)

_The Visual Hull Concept for Silhouette-Based Image Understanding._ IEEE TPAMI 16(2), pp. 150–162. https://doi.org/10.1109/34.273735 (ADR-004).

### Tencent Hunyuan3D 2.0

Repository and report: https://github.com/Tencent-Hunyuan/Hunyuan3D-2 (read 2026-12-02: about 6 GB VRAM for shape, 16 GB for shape and texture; `low_vram_mode`; local `api_server.py`). Community license excludes the EU, UK and South Korea.

## 6. Evacuation drills and serious games

- Feng, González, Amor, et al. (2018). _Immersive virtual reality serious games for evacuation training and research: A systematic literature review._ Computers & Education 127, pp. 252–266. https://doi.org/10.1016/j.compedu.2018.09.002
- Catal, Akbulut, Tunali, et al. (2020). _Evaluation of augmented reality technology for the design of an evacuation training game._ Virtual Reality 24, pp. 359–368 (online 2019). https://doi.org/10.1007/s10055-019-00410-z
- Great ShakeOut, Drop, Cover, and Hold On: https://www.shakeout.org/dropcoverholdon/
- Earthquake Country Alliance, "Drop, Cover, and Hold On": https://www.earthquakecountry.org/dropcoverholdon/ (read 2026-12-04). Most injuries come from falling and flying objects (TVs, glass, bookcases); do not run outside or to other rooms while it shakes; take shelter under a sturdy table or, with no furniture nearby, next to an interior wall; windows, facades and architectural details are the first parts to fall; doorways are no stronger than the rest of a modern house, and the "triangle of life" is not recommended. **Applied:** Z-Day Drill's guide cards (the unsafe spots, the safe spots, no doorway as a safe spot) and its drill (a safe spot counts only within 3 m, `DRILL.safeNearM`; otherwise the person holds on where they are).

## 7. Data

- OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0: https://www.openstreetmap.org/copyright
- OSM wiki, `emergency=assembly_point`: https://wiki.openstreetmap.org/wiki/Tag:emergency=assembly_point

## 8. 3D assets

- Khronos, glTF 2.0 specification, section 3.4 "Coordinate System and Units": https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html (read 2026-12-03). Right-handed, +Y up, the front of an asset faces +Z, linear distances in metres. **Applied:** the fixed `axes` of `asset.json` and the scale and pivot checks (AS-01, ADR-024).
- Google ARCore, Scene Viewer, "File requirements for models": https://developers.google.com/ar/develop/scene-viewer (read 2026-12-03). Recommended at most 100,000 triangles, with 30,000 to 50,000 as the ideal range; 10 materials; textures up to 2048 × 2048; 10 MB recommended and 15 MB at most; "1 unit = 1 meter"; the front faces +Z. **Applied:** `ASSET_RULES` in `skeleton/packages/assets/src/check.ts` (AS-03).
- Unity manual, LOD Group, "Transition (% Screen Size)": https://docs.unity.com/en-us/engine/current/manual/analysis/graphics-performance-profiling/lod/lod-group/class-lodgroup (read 2026-12-03). A level becomes active at a share of the screen height the object fills. **Applied:** each level's `screen` share and `levelDistances` in `lod.ts` (AS-03).
- glTF Transform 4.5.1 (Don McCurdy), `simplify`, `meshopt`, `weld` and `getBounds`: https://gltf-transform.dev (read 2026-12-03 through Context7); meshoptimizer 1.3.0 (Arseny Kapoulkine), the simplifier and the Meshopt codec: https://meshoptimizer.org/. **Applied:** `hk assets lod` and the inspector in `skeleton/tools/cli/` (AS-03).
- Dudash, B. (2007). _Animated Crowd Rendering._ GPU Gems 3, chapter 2, NVIDIA. https://developer.nvidia.com/gpugems/gpugems3/part-i-geometry/chapter-2-animated-crowd-rendering (read 2026-12-04). Instancing cuts the CPU cost of draw calls, state changes and buffer updates; animation frames encoded in a texture and read in the vertex shader let each instance be at its own frame; almost 10,000 animated characters at 30 frames per second on a 2007 desktop GPU. **Applied:** ADR-027, CR-01 and CR-03 (one `InstancedMesh` per mesh, vertex animation textures).
- three.js, `InstancedMesh`: https://threejs.org/docs/pages/InstancedMesh.html (read 2026-12-04). `count` sets how many instances are drawn; `setMatrixAt` sets each instance's transform; the bounding sphere is recomputed with `computeBoundingSphere()`. **Applied:** `buildCrowd` and `show(n)` in `skeleton/packages/viewer/src/crowd/crowd.ts` (CR-01, CR-02).
