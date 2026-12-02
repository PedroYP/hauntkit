# Requirements: Viewer core (Task 2)

## Introduction

`@hauntkit/viewer` is the heart of the kit. Task 2 delivers its skeleton: the `createARApp(config)` entry point, the capability object, a platform adapter interface with the 3D preview adapter, lifecycle hooks, a module registry, i18n with typed keys and length budgets, themes as tokens, and the `hello-ar` example. Real AR (WebXR adapter) is Task 3.

## Glossary

- **Manifest**: the data part of an app's configuration (id, title, capabilities, fallback, placement), validated with zod.
- **Capability**: something the device or platform may or may not provide (hit-test, anchors, planes, depth, light, DOM overlay, camera access, geolocation, orientation).
- **Adapter**: the only code allowed to talk to a platform API (WebXR, the preview's simulated world, the emulator).
- **Budget**: the maximum length of a visible string, set by the string's type (its key suffix).

## Requirements

### 1. Configuration

1.1 WHEN `createARApp` receives a manifest THE viewer SHALL validate it and, IF it is invalid, THEN reject with a message that names every invalid field by its path.
1.2 THE manifest SHALL declare required and optional capabilities and a fallback (`preview` or `none`).
1.3 THE theme SHALL be validated; IF the button height is below 44 px THEN validation SHALL fail (minimum touch target).

### 2. Capabilities

2.1 THE viewer SHALL resolve a single capability object at start and expose it to the app and modules.
2.2 THE viewer SHALL map manifest capabilities to WebXR feature descriptors and request them as optional features, then check what the session granted.
2.3 WHEN a required capability is missing and the fallback is `preview` THE viewer SHALL run the preview and state the reason; IF the fallback is `none` THEN it SHALL show the reason without starting.
2.4 THE viewer SHALL derive a device tier (high, medium, low) from capabilities, memory and cores, lowered when the measured 90th-percentile frame-loop cost exceeds its budget.

### 3. Platform adapters

3.1 THE viewer SHALL talk to platforms only through the `PlatformAdapter` interface.
3.2 THE preview adapter SHALL render the scene with an orbit camera, a ground grid and a simulated table, and SHALL place the content on the table so apps see the same `onPlace` call as in AR.
3.3 THE preview adapter SHALL read the viewport size only on `resize`, not every frame.

### 4. Lifecycle and modules

4.1 THE viewer SHALL call `build`, `onStart`, `onPlace`, `onFrame`, `onQualityChange`, `onReset` and `onExit` hooks.
4.2 IF a hook throws THEN THE viewer SHALL record the error with the hook name, keep running, and expose the last error.
4.3 THE viewer SHALL set up modules in dependency order and IF a dependency is missing or circular THEN fail with a message naming the modules involved.

### 5. Languages

5.1 THE viewer SHALL resolve the language from the `?lang=` query, then a stored preference, then the browser languages, then English.
5.2 THE viewer SHALL merge its own strings with the app's strings; app strings SHALL override viewer strings with the same key.
5.3 THE translation function SHALL interpolate `{name}` placeholders and fall back to English for a missing key.
5.4 THE string checker SHALL report missing or extra keys between languages, mismatched placeholders, keys without a known type suffix, and strings over their budget.

### 6. Themes

6.1 THE viewer SHALL turn theme tokens into CSS custom properties on the document root; apps SHALL change style without changing structure.

### 7. Diagnostics (minimal, extended in Task 4)

7.1 THE viewer SHALL keep a bounded event log (400 events) whose fixed fields (`t`, `type`, `mode`) cannot be overwritten by event data.

## Correctness properties

- P1 Every invalid manifest produces at least one issue whose path is non-empty and appears in the message.
- P2 `xrFeaturesFor` returns each WebXR feature at most once, and never includes non-XR capabilities (geolocation, orientation).
- P3 `evaluateRequirements` returns mode `ar` if and only if every required capability is present.
- P4 `orderModules` returns every module exactly once and each module after all its dependencies.
- P5 `checkStrings` reports no problem for identical key sets within budget, and reports every key removed from one language.
- P6 `interpolate` replaces every provided placeholder and leaves unknown ones visible.
- P7 The event log never exceeds its capacity and fixed fields always keep their original values.
- P8 The device tier never rises when the loop cost increases (monotonic).
