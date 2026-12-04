---
name: device-test-session
description: Test a HauntKit app on an Android phone connected over USB. Covers enabling USB debugging (per brand, step by step for non-technical people), connecting, opening the app, recording the screen with telemetry, analysing contact sheets, and writing findings to the logbook. Use when someone wants to try a change on the phone, when a milestone is ready, or when something only reproduces on the device.
---

# Phone test session

The goal is that the agent can see what the person sees on the phone: live viewer state, screenshots, and recordings turned into contact sheets (grids of time-stamped frames). Talk to the person in their own language. Write files in English.

## 0. Before starting

1. Run `npm run doctor`. If "Phone over USB" is OK, skip to step 2.
2. The MCP server `hauntkit-device` must be enabled. If its tools are missing, ask the person to copy `skeleton/tools/device-mcp/mcp.example.json` to `.kiro/settings/mcp.json` (or merge it) and reconnect MCP servers.
3. Ask the person to turn on **Do Not Disturb** and to **close floating windows** (picture-in-picture videos, chat bubbles). Notifications and floating windows appear in recordings even while Chrome is in front (FN-005, FN-009).
4. Read battery and heat with `battery_thermal` and record them. **Heat never cancels or postpones a test** (the team's policy since 2026-12-03, FN-017): note the skin temperature at the start and every 30 s, say it in the field note next to frame rate and tracking results, and continue. Android's thermal status can say "none" at 56 °C skin (FN-013), so read the SKIN sensor, not the status. A plan may still choose `"heat": "stop"` if its owner asks for it.
5. End every AR session the agent started once the check is done (`window.__hk.ctx.exit()`), so the camera does not stay on and heat the phone.
6. Do not edit app or kit source while a phone session runs. The dev server reloads the page on save, which ends the AR session and loses the counters in the page (FN-014). Note the fix and apply it after `record_stop`.

## 1. Enable USB debugging (explain step by step)

Use a data cable (some cables only charge). Then:

**Every Android phone**

1. Settings → About phone → tap **Build number** 7 times until it says "You are now a developer". Some brands require the screen-lock PIN.
2. Settings → System → Developer options → turn on **USB debugging**.
3. Plug the phone into the computer and unlock it. On the prompt "Allow USB debugging?", tick "Always allow from this computer" and press **Allow**.

**Brand differences**

- **Xiaomi, Redmi, POCO (MIUI / HyperOS):** "Build number" is called **MIUI version** or **OS version** (Settings → About phone). Developer options are in Settings → Additional settings → Developer options. Also turn on **USB debugging (Security settings)**, which needs a signed-in Mi account and SIM data. Without it, the agent cannot send taps. MIUI may block `adb shell input tap` anyway, so scene taps are done by the person.
- **Samsung (One UI):** Settings → About phone → Software information → Build number. Developer options appear at the bottom of Settings.
- **Huawei / Honor:** Settings → About phone → Build number. Also allow "Allow ADB debugging in charge only mode" if the prompt never appears.
- **Motorola, Google Pixel, Nokia (stock Android):** as above. Developer options are under System.
- **OPPO, realme, OnePlus (ColorOS):** Settings → About device → Version → Build number. Developer options are under Additional settings or System settings.

If the doctor says "connected but not authorized", the person must unlock the phone and accept the prompt. If the phone does not appear at all, try another cable or USB port and set the USB mode to "File transfer".

## 2. Ask first, then let the person start AR

The person may not be looking at the phone or at the chat when a test begins (FN-015). Nothing happens on the phone without their answer, and AR never starts behind their back.

1. The person starts the dev server (never start servers from the agent shell), for example `npm run dev -w @hauntkit/example-hello-ar`. Put that command in the plan's `serverCommand`: when the page does not answer, the dialog asks for it and the test waits until it answers.
2. Write a test plan in `.kiro/local/plans/<name>.json` (git-ignored). The schema is `planSchema` in `skeleton/tools/device-mcp/src/plan.ts`:
   - `title` and `purpose`, in the person's language;
   - `url`;
   - `recordSeconds` (at most 170; keep it at 60 or less on a phone that heats quickly, FN-016);
   - `capture`: `{ "mode": "video" }` (default, 10 Mbps; `bitRateMbps` from 2 to 20; `size` such as `"720x1600"` halves the pixels the phone encodes). **Use video for every test of AR behaviour**: the team asked for it, because a still every 2 s hides subtle movement (FN-023). `{ "mode": "stills", "everyS": 3 }` takes a raw screenshot every few seconds instead; use it only when the person asks for it;
   - `steps`, each with `atS` and `say`, the instruction shown on the phone at that second, in the bar's line; set `stepShowS` (for example 4) when the test watches that line itself, such as the recovery strip, so the instruction does not cover it;
   - optional `sample` (a page expression read every few seconds);
   - `heat`: `record` (default: temperatures are logged, shown in the dialog and marked in `summary.json` when they pass `maxSkinC` (43) and `stopSkinC` (49), and the test goes on) or `stop` (the old behaviour: refuse above `maxSkinC`, wait up to `coolWaitS`, stop at `stopSkinC`).
3. Run the guided session as a background job:
   `node scripts/job.ts run <name> -- skeleton/tools/device-mcp/src/guided.ts .kiro/local/plans/<name>.json`
   It checks the heat, then opens a **dialog on top of every window** at the computer with the plan: what is tested, how long, and each step. Only a "Yes" opens the page on the phone, which shows the steps as a banner. The person presses "Iniciar AR" when ready; the script records for the planned time, shows each step as a notice and reads the heat every 30 s. Then it ends AR, removes the banner and writes `summary.json` next to the recording.
4. From the Kiro chat, with the `hauntkit-device` server enabled, use the tools in the same order: `confirm_test` (the dialog), `open_url`, `phone_brief`, then wait in `viewer_state` until the person has started AR. Do not press "Iniciar AR" over CDP unless the person asked you to.
5. Say the same plan in the chat. If a recording does not show what you needed, write a new plan and ask again.

## 3. Agree on a test route

Write the route as numbered steps, each with **what to do** and **what should be seen**. A recording without a route rarely covers what matters. Example:

1. Press "Start AR" and allow the camera. → The hint says "Move the phone slowly over a surface".
2. Point at a table and move slowly. → An orange ring appears on the table.
3. Tap once. → The cube appears, FRONT towards you.
4. Cover the camera for 10 s, then uncover it. → (from T07) A strip explains what happened. Everything stays in place.
5. Press "Exit". → Back to the start screen.

After a change in behaviour, also repeat what the person valued before. Regressions in features nobody is looking at go unnoticed.

To ask at the end of the turn, mark a milestone: `node scripts/milestone.ts mark "<title>" "<step>" ... --url <url>`. The Stop hook asks once.

## 4. Record and analyse

1. The person presses "Iniciar AR" and taps in the AR scene. `cdp_eval` with `userGesture: true` can press buttons and `window.__hk.place()` is the scripted equivalent of a tap, but use them only when the person asked for it.
2. Start `record_start` **after** the AR session has begun (`stage` is `scanning`). Use 60 to 150 s and telemetry every 1000 ms. On the team's phone, skin temperature rose about 11 °C in 2 minutes of AR with recording while charging (FN-014), so keep recordings short.
3. Guide the person through the route, one step at a time.
4. Call `record_stop`. It returns a contact sheet of the whole recording, the telemetry file (stage, tracking, fps, loop p90, candidate, focus) and any focus changes.
5. If `record_stop` could not pull the video, it stays on the phone (the path is in the message): free space and pull it with adb. A video whose end was cut can be rebuilt with `skeleton/tools/device-mcp/src/recover.ts` and the codec header of another recording from the same phone with the same settings (FN-023). **Never record the phone's screen outside a test the person accepted**, not even a 2 s reference: it can capture another app (FN-023).
6. Read the telemetry next to the sheet. To look closer at a moment, call `contact_sheet` with `startS`/`endS`: 48 tiles (8 × 6) over 4 s show 12 frames a second, enough to see content shake or drift. Use `screenshot` with mode `page` for a full-resolution still of the page alone.
7. Describe only the app under test. If the focus left Chrome during the recording, or a floating window covers part of the screen, ignore that content and do not describe it.
8. **Undo every change a scripted check makes to the live page** before handing the phone back. Test targets (`ctx.ui.edge.track`), notices, language switches and extra levels stay in the page after the check ends and after Exit, and the person will read them as app behaviour (FN-011). Keep the function that `track` returns and call it, or reload the page (`cdp_eval` with `location.reload()`) and tell the person.

What to look for:

- **UI:** text cut off, two lines where one was designed, controls covering the scene, controls out of thumb reach.
- **Stage and placement:** content appearing where expected, after one tap, facing the user.
- **Tracking:** drops in fps, `tracking` changes, candidates flickering.
- **Errors:** `lastError` and `logcat` (Chrome and ARCore lines).

## 5. Record findings

- Add a field note to `docs/logbook/field-notes.md` (`FN-NNN`): date, device, conditions, the numbers, and what was seen. Mark each claim measured, verified or not verified.
- Bugs go into the current task. Mention them in the journal entry with the field note ID.
- Session files stay in `sessions/` (git-ignored). Copy a contact sheet into `docs/` only if the person agrees and it shows nothing private.
- **Never delete a recording.** The team keeps every session video for the demo. A video at 10 Mbit/s takes about 75 MB per minute. When the disk runs low, tell the person how much is left and ask them to move old session folders to other storage; do not delete them.
- List each recording worth showing in `docs/logbook/pitch-material.md` under "Recordings kept", with its folder name and what it shows.
