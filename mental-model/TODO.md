# TODO

This file is the working list. Check items off as they land. Do not treat a demo that “looks fine” as done; each item needs tests or a documented decision.

---

## Waiting for the owner's decision

Found by the document check on 2026-12-22. Take these up one at a time; nothing here is decided yet.

- [x] **Say that the license changed since 1.0**
  - Done (2026-12-22): `CHANGELOG.md` (2.0.0) and “Upgrading from 1.0” in the detailed README say that the license has changed. By the owner's choice, they do not say what the earlier license was.
- [x] **Say that a hosted copy needs the license with it**
  - Done (2026-12-22): both README files say to include `LICENSE`, and the four shipped files start with a copyright and license notice (see `DESIGN_AND_DECISIONS.md`, “Copies carry `LICENSE`, and the shipped files carry a copyright notice”).
- [x] **Old code comments that are not in `TRIMMED.md`**
  - Done (2026-12-22): 90 comments from every earlier version of `supertimeout.js` are archived there, in the section “Older comments that were not archived when they were removed”. The earlier license lines and version numbers are left out on purpose.
- [x] **How `FrameLoop` finds the core in the npm package**
  - Decided (2026-12-22): with a normal `import` of the core (see `DESIGN_AND_DECISIONS.md`, “Copies share the global pause, not the library”). It is built together with the ESM files.

The copyright years 2024–2027 in `LICENSE` are intentional (confirmed by the owner, 2026-12-22). Do not “correct” them.

---

## 1. Correctness (must fix)

These are real state-machine bugs. The library is not reliable until they are gone.

- [x] **Restart from the completion callback**
  - Today SuperTimeout nulls the id, runs `callback()`, then `_getLost()`.
  - If the callback calls `this.restart()`, restart thinks the instance is still in `listOfAllTickingSuperTimers` and does not re-add it. Then `_getLost()` removes the *new* ticking timer.
  - Result: the timer runs but `pauseAllSuperTimers()` / `unpauseAllSuperTimers()` ignore it.
  - Fix: remove from the list *before* the callback, or treat “completed” as a first-class state so restart always re-enlists.

- [x] **Throwing callbacks**
  - SuperTimeout: if `callback()` throws, `_getLost()` never runs. Dead instances stay in the global list forever.
  - SuperInterval: if `callback()` throws, `startTime` is not updated. The next pause uses a stale start time and `remainingTime` goes wrong.
  - Fix: run cleanup / `startTime` updates in `finally`. Decide whether a throw stops an interval or only that tick (document it).

- [x] **Re-entrancy from inside callbacks**
  - SuperInterval resume catch-up does `callback()` then `_set()` then `remainingTime = delay`.
  - If the callback calls `pause()`, `clear()`, or `restart()`, `_set()` still runs afterward. You can be “paused” while a new `setInterval` is ticking.
  - Fix: make pause / resume / clear / restart / fire atomic. After a callback, re-read state and do not start a timer that the callback already cancelled.

- [x] **`remainingTime` can go negative and then keep shrinking**
  - `pause()` always does `remainingTime -= elapsed` with no clamp.
  - Background-tab throttling, a long GC pause, or pausing after a tick should have fired all make `elapsed > remainingTime`.
  - Resume then calls `setTimeout` with a negative delay. Repeated pause/resume without a full reset compounds this.
  - Fix: clamp to `[0, delay]`. Treat `0` as “fire on next resume” or “already due,” and document which.

- [x] **Invalid delays (`NaN`, `Infinity`, 32-bit overflow)**
  - `typeof NaN === "number"` and `NaN <= 0` is false, so `Math.ceil(NaN)` becomes the delay. `Infinity` also passes.
  - Native `setTimeout` / `setInterval` use a 32-bit signed integer (`2147483647` ms, ~24.8 days); larger delays silently overflow and fire immediately.
  - Fix: reject non-finite numbers and decide how to handle `> 2147483647` (reject or cap). Decide whether `delay === 0` is allowed (native `setTimeout` allows it; this library currently does not).

- [x] **Stale timer ids used as lifecycle flags**
  - After pause, SuperTimeout keeps a *cleared* `timeoutID` so `resume()` still works. SuperInterval does the same with `intervalID` and never nulls it on pause.
  - That is why `this.intervalID = null` around `super()` is so fragile.
  - Fix: store real handles separately from an explicit status (`idle` | `running` | `paused` | `cleared` | `completed`). Never treat a cleared numeric id as “still alive.”

- [x] **`remainingTime` is not a live countdown**
  - It only updates on pause (and on timeout complete). Reading it while running returns the original delay, not time left.
  - Fix: either compute it on get (`delay - elapsed` while running) or document and name it so nobody treats it as live. Prefer a getter for commercial API quality.

- [x] **Snapshot iteration in `pauseAll` / `resumeAll`**
  - `pauseAllSuperTimers()` and `unpauseAllSuperTimers()` iterate directly over the live registry. If a `resume()` fires a due timer synchronously or a callback creates/clears another timer mid-loop, entries can be skipped.
  - Fix: iterate over a shallow copy (`[...registry]`).

---

## 2. API and design (commercial contract)

The 1.0 surface was a pair of classes plus a few globals. That is fine as a v1 shape, but the contract has to be explicit and hard to misuse.

- [x] **Stop overloading inheritance**
  - SuperInterval extends SuperTimeout mainly to reuse `_reset` / `restart` / `clear` / the global list. Parent fields exist only to dodge `super()` bugs.
  - Prefer a shared base (`SuperTimer`) or composition. Interval should not inherit timeout-complete behavior it does not have.

- [x] **Make “private” methods actually private**
  - `_start`, `_set`, `_reset`, `_getLost` can be called from outside and skip public guards.
  - Use `#` private fields/methods (or a closure) so the public API is only constructor, `pause`, `resume`, `clear`, `restart`, and remaining-time.

- [x] **Decide auto-start vs explicit `start()`**
  - Today construction starts the timer immediately. That matches native `setTimeout`, but makes tests and “create then pause” awkward.
  - Keep auto-start for compatibility, or add an option. Do not leave it implicit in comments only.
  - Done (2026-12-20): `new` still starts at once. `SuperTimeout.createStopped()` / `SuperInterval.createStopped()` make an idle timer that waits for the new `start()`. `start()`, `pause()`, and `resume()` return `true` / `false`, and `start()` warns once per timer on probable mistakes (decision logged in `DESIGN_AND_DECISIONS.md`; 11 new tests).
  - Note for groups: `TIMER_GROUPS_PLAN.md` proposes `new SuperTimeout(fn, 5000, { group })`, which the extra-arguments decision rules out, because that object would go to the callback. `createStopped()`, then adding the timer to its group, then `start()`, is one way out. Settled (2026-12-20, `DESIGN_AND_DECISIONS.md`, “Timer groups: membership and lifecycle rules”): the `{ group }` option is dropped, and `group.add()` works on running timers too, so `createStopped()` is optional.

- [x] **Registry should not be a public `var`**
  - `listOfAllTickingSuperTimers` was a global array. Two copies of the 1.0 script threw. Any widget on the page could pause every other widget’s timers. Callers (and the demos) poked the array directly.
  - Fix: hide the registry. Export `pauseAll` / `resumeAll` (name them consistently). If inspection is needed, export a read-only snapshot or a `size` getter — not a mutable array.
  - Done: private `Set` plus `getActiveSuperTimerCount()`. Loading the script twice no longer throws, and the first loaded copy is kept, so every timer stays in one registry (see the High finding in `BUG_HUNT_FINDINGS.md`; mixing an ESM copy with a script copy is left to packaging).
  - Consider **groups / namespaces** so an app can pause “lesson timers” without pausing unrelated SuperTimers on the same page. The design is settled (`DESIGN_AND_DECISIONS.md`, the “Timer groups” entries; background in `TIMER_GROUPS_PLAN.md` and `TIMER_GROUPS_DESIGN_DISCUSSION.md`).
  - Done (2026-12-21): `SuperTimerGroup`, `addSuperPausable()`, and `removeSuperPausable()` are built, after the last open details were confirmed and logged (“Timer groups and pausables: the last open details”). The README documents them, and 18 new tests cover them. `group.clearTimers()` followed the same day (logged as “`group.clearTimers()`: keep links by default, `{ unlink: true }` to drop them”), with 7 more tests (82 in all), and option errors now point out likely typos.

- [x] **`pauseAll` / `unpauseAll` naming**
  - `unpause` vs instance `.resume()` is inconsistent. Pick one verb (`pause` / `resume`) and use it everywhere.

- [x] **`.clear()` on `undefined`**
  - Documented: `myTimer.clear()` throws if `myTimer` is undefined, unlike native `clearTimeout`.
  - Keep the throw (safer) but show a safe pattern in the README (`timer?.clear()`). Do not surprise commercial users.
  - Done: the README Warning section shows `?.` with an explanation, its limits, and an `if` fallback for older browsers. The library still throws.

- [x] **Callback `this` and extra arguments**
  - Native timers accept extra args and a `this` binding via `.bind`. Decide and document. Commercial APIs usually accept rest args or an options object, not silent differences.
  - Done (2026-12-20): extra constructor arguments go to the callback on every call, and `this` stays the timer (decision logged in `DESIGN_AND_DECISIONS.md`; documented in the README; covered by three tests).

- [x] **Clock source**
  - `Date.now()` desyncs from throttled timers in background tabs.
  - Evaluate `performance.now()` for elapsed math. Document that hidden-tab behavior follows the browser, not wall-clock promises.
  - Done (2026-12-20): elapsed math uses `performance.now()`, with `Date.now()` as the fallback. `remainingTime` is rounded up to a whole number. The README says background-tab and sleep behavior follow the browser or Node. Three new tests cover system-clock jumps, fractional clock values, and the fallback.

- [ ] **What “app freeze” actually means**
  - README already says native timeouts, media, and CSS keep running. For commercial quality, either:
    - stay a timer helper and say so in one sentence at the top of the README, or
    - offer an optional freeze helper that also pauses CSS `animationPlayState` / media **only for elements the caller passes in**. *(Superseded on 2026-12-21: the add-on scans for what it can find and wraps what it is handed; it pauses CSS animations with the Animation API, not `animationPlayState`.)*
  - Do not imply SuperTimeout freezes the whole page.
  - Decided (2026-12-20, see `DESIGN_AND_DECISIONS.md`): stay a timer helper for now. The README now says near the top that only SuperTimeout's own timers pause. Freezing more comes later through DOM-free pausables built with timer groups (`TIMER_GROUPS_PLAN.md`), then an optional DOM add-on after packaging. Pausables were built on 2026-12-21, and the README shows how to wrap media or a game loop as one. Left unticked until the DOM add-on lands.
  - Designed (2026-12-21 and 2026-12-22, logged in `DESIGN_AND_DECISIONS.md` from “The add-on comes before packaging…” through “Releases…”): the add-on now comes **before** packaging. It is `supertimeout-extras.js` with one global, `SuperTimeoutExtras`: `AllMediaAndAnimationsPausable` (scans media, animations and inline SVG), the adapters `MediaPausable` and `AudioContextPausable`, the `onResumeRefused` option, and a pausable frame loop, `FrameLoop`. It never replaces browser built-ins and does not try to pause `speechSynthesis`. It ships as 2.1.0, together with the first npm package.
  - Frame loop designed (2026-12-22, logged in the six `FrameLoop` entries of `DESIGN_AND_DECISIONS.md`): `FrameLoop` (name confirmed) is a real super timer through an internal, versioned core hook; it starts at once, with `createStopped()` for a loop that waits; its callback gets `frame.delta` and `frame.runTime`, with `maxDelta` 100 ms by default; errors and control inside the callback follow `SuperInterval`; it supports dedicated Web Workers; it is labeled experimental in 2.1.0.
  - Steps, in order (those not marked “Done” are still open):
    - Done (2026-12-22): the core's internal hook and delay-free mode, in `supertimeout.js` 2.1.0-dev, with 13 new tests. Checked against 2.0.0 with 6,000 random runs (no difference for existing timers), and with real `requestAnimationFrame` in headless Chrome 159, Edge 159, and Firefox 162, on a page and in a dedicated worker.
    - Done (2026-12-22): the page scan and the media and audio adapters, in the new `supertimeout-extras.js`, with 36 tests in `test/supertimeout-extras.test.js`. Checked with real media, animations, nested SVG, and `AudioContext`s in headless Chrome 159, Edge 159, and Firefox 162, with autoplay allowed and blocked. A randomized `AudioContext` stress test found, and after the fix no longer finds (1,399 rounds), sound leaking into a pause when an older `resume()` took effect after a newer `suspend()`. Every browser feature it uses is within the floor by MDN's data (checked 2026-12-22). Run on the old devices later the same day (results below).
    - Done (2026-12-22): `FrameLoop`, in `supertimeout-extras.js`, with 15 tests. Checked in headless Chrome 159, Edge 159, and Firefox 162: on a page, in a dedicated worker drawing on an `OffscreenCanvas`, in a hidden tab, and with a slow page; 20 random pauses left its times within 9 ms of the clock. In shared workers, and in Chrome's and Edge's workers started by another worker, creating a loop throws a clear error.
    - Done (2026-12-22): `supertimeout-extras.d.ts` with `types/check-extras.ts` (30 mistakes that must not compile), on TypeScript 4.9.5 and 7.1.2, for pages and for Web Worker projects. The detailed README has a section on the add-on, marked as coming in 2.1.0; its examples were run unchanged in headless Chrome 159, Edge 159, and Firefox 162.
    - In the detailed README, change `addSuperPausable()` / `removeSuperPausable()` to `subscribeToSuperTimerGlobalPause()` / `unsubscribeFromSuperTimerGlobalPause()` when 2.1.0 is released, and mention the old names as aliases. Also add `isSuperTimerGlobalPauseActive()` to the API reference, and move it and the pause-button example from the add-on section to “Pausing one timer and pausing all”. The core's side is done (2026-12-22; renamed again on 2026-12-24).
    - When 2.1.0 is released, in the detailed README: remove the “Coming in 2.1.0” note, reword “It is one file with no dependencies, about 23 KB”, and change its `v2.0.0` links (the library, its source, and its types) to `v2.1.0`. In `README.md`, change the `v2.0.0` links too, and reword the line that says the add-on is coming in 2.1.0 (added on 2026-12-23), with its `<script>` tag. Also describe in the detailed README how several copies share the global pause (“Installation”, `getActiveSuperTimerCount()`), with its limits: a separate 2.0.0 copy, an object subscribed in two copies, and test tools that reload modules.
    - When 2.1.0 is released, in the notice at the top of the four shipped files: change `2.1.0-dev` to `2.1.0`, and the `LICENSE` link from `blob/main` to `blob/v2.1.0`. Change the link back to `blob/main` when the next `-dev` version starts.
    - Done (2026-12-22): README recipes for pausing Howler, GSAP, and Lottie along with super timers, in the detailed README, “Howler, GSAP, and Lottie”. Their code was run as written there with the real libraries (Howler 2.2.4, GSAP 3.15.1, lottie-web 5.13.0) in the desktop app's Chromium browser, against 2.0.0 and 2.1.0-dev, and with both of Howler's sound modes. Not run in Firefox or on the floor devices.
    - Done (2026-12-22): the add-on's checks as logged in “Add-on testing”: current headless Chrome, Edge and Firefox (page and dedicated worker), then the owner's Windows 7 PC and old Android phone.
      - Checked there, on a page and in a worker: that a `FrameLoop`'s running time leaves pauses out. The core compares `requestAnimationFrame` times with `performance.now()`; the two clocks agreed in current Chrome, Edge, and Firefox, but not in Chrome 106's workers (see the phone's results).
      - Also checked there: a `FrameLoop` in a worker that another worker started must either work or throw the clear error.
      - **Done on the phone (2026-12-22):** Android 6.0, Chrome 106.0.5249.126, `supertimeout-extras.js` sha256 `3de244c8…`. Every check passed: the core, `FrameLoop` on the page and in a dedicated worker, CSS and SVG animations, audio elements, `AudioContext` (23 rounds of quick changes, no sound during a pause), a real autoplay refusal, and 60 s in the background. A worker started by another worker throws the clear error. The first run found a bug: in this Chrome's workers, frame times count from the device's start and not from the worker's (a Chromium bug fixed in late 2022), so a pause was not left out of `frame.delta`. Fixed, with 3 tests; the times are now within 6 ms of the clock there.
      - **Seen on the phone, not reproduced:** between 11:49 and 12:04 the tab crashed (“Aw, Snap”) whenever an `AudioContext` was suspended and resumed quickly, also in tests that did not call the add-on. The same pages ran without a crash from 12:07 on, and one browser call then hung for 11 s before going on, so the phone's audio system is the likely cause. Watch for it at later device visits.
      - **Done on Windows 7, Chrome 109.0.5414.120 (2026-12-22):** the same files, and every check passed, including `AudioContext` (26 rounds) and a real autoplay refusal. Frame times in its workers are on the right clock. A worker started by another worker throws the clear error. Hidden for 166 s, a 1 s `SuperInterval` ticked 59 times and the browser's own `setInterval` 61 times: two wake-ups came more than 50 ms late, which costs one beat each, as logged.
      - **Done on Windows 7, Firefox 115.37.0esr (2026-12-22), the Firefox floor itself:** the same files, and every check passed, including `AudioContext` (23 rounds) and a real autoplay refusal. A nested `<svg>` shares its parent's clock, and a worker started by another worker runs a loop, as in current Firefox. Hidden for 300 s, a 1 s `SuperInterval` ticked 300 times and the browser's own `setInterval` 189 times.
      - **The add-on's device check for 2.1.0 is complete.** Not run: Chrome 96, Samsung Internet 17, and Edge 109.
      - **Open: check the core again on the phone.** `supertimeout.js` changed after that check (the shared global pause, 2026-12-22). Before 2.1.0, the final files run on the owner's Android phone only; the owner chose not to repeat the Windows 7 PC, so Chrome 109 and Firefox 115 have run only the earlier core.

- [ ] **A separate add-on for Howler (2.2.0, after 2.1.0 is released)**
  - Decided (2026-12-22, see `DESIGN_AND_DECISIONS.md`, “Howler gets its own add-on in 2.2.0; until then, a README recipe”). Names, API, and behavior are still open.
  - What the recipe cannot do well, to settle in the design:
    - It needs one call per `Howl`, before the first `play()`. Idea: accept a list. Do not use Howler's private data or replace its `Howl` class.
    - `howl.pause()` during a pause does not last; the sound plays again on resume.
    - A refused resume is not reported. Idea: an `onResumeRefused` option, as in `supertimeout-extras.js`.
    - Howler ends a running `fade()` when a sound pauses. No clean way around it is known.
  - Do not pause `Howler.ctx`: Howler times the end of each sound with `setTimeout`, so sounds would end during the pause (measured 2026-12-22).

---

## 3. Packaging and distribution

A script tag on GitHub Pages is not a product.

- [x] **Choose a license and restore a `LICENSE` file**
  - The license had to be settled before 2.0.0.
  - Done: Community Source-Available License (see `DESIGN_AND_DECISIONS.md`, 2026-12-20).

- [ ] **Ship as a real package**
  - `package.json` with name, version, description, license, repository, `main` / `module` / `exports`, `files`.
  - Support ESM and a browser IIFE (script-tag) build so existing HTML demos still work.
  - Optional: CJS if you care about older Node bundlers.
  - Order (decided 2026-12-21 and 2026-12-22, see `DESIGN_AND_DECISIONS.md`): packaging comes after the add-on. The first npm version is 2.1.0 and carries the core and the add-on, with the add-on as a second entry point, `supertimeout-js/extras`. Decided on 2026-12-22: the name, `supertimeout-js`, the formats, script tag and ESM without CommonJS, and how several copies share the global pause. The rest of packaging is still open.
  - Built (2026-12-23, see `DESIGN_AND_DECISIONS.md`, “The ESM files are generated from the script-tag files”): `build-esm.mjs`, the generated `.mjs` and `.d.mts` files, `package.json` with `"private": true`, and `test/package.test.js`. All 171 tests pass on Node 22.24, 24.24, and 26.15. Headless Chrome 159, Edge 159, and Firefox 162 ran two imported copies, a script-tag copy, and `FrameLoop` together, and paused and resumed them all at once; a module worker ran a timer.
  - Left: the `files` list with a check of what the package contains, the author field, whether section 3 of `LICENSE` allows the copies that npm and CDNs make, a test with a bundler, the README's part about `import`, and the owner's npm account and first publish.

- [x] **TypeScript types**
  - Either convert the source to TypeScript or add JSDoc + a committed `.d.ts`. Commercial consumers will not guess the API.
  - Done (2026-12-21): a hand-written `supertimeout.d.ts` for the script-tag globals, for TypeScript 4.9 and newer (decision logged in `DESIGN_AND_DECISIONS.md`, “TypeScript types”). `types/check.ts` holds code that must compile and 41 mistakes that must not, including values whose type only might be a timer or a group. It passes on TypeScript 4.9.5 and 7.1.2, with and without the DOM library, and with `exactOptionalPropertyTypes`. Checked once by hand outside the repository: that `{ ignoreGlobalPause: undefined }` and `{ unlink: undefined }` are accepted without `exactOptionalPropertyTypes` and rejected with it, and that a JavaScript file with `// @ts-check` and a `/// <reference>` comment gets the types. Not checked: VS Code itself.
  - Left for packaging: ~~an `export` form of the types for `import` users~~ (done, below), and a CI step that runs the type check.
  - The types for `import` (2026-12-23) are generated from the `.d.ts` files. The code of `types/check.ts` and `types/check-extras.ts`, changed by hand outside the repository to import the package, passes on TypeScript 4.9 and the current release, also with the older `moduleResolution: node` on 4.9. The repository has no saved version of this check yet; it belongs with the CI step.

- [x] **Semantic versioning and `CHANGELOG.md`**
  - Current code is “version 1.0” in a comment. Start real semver. Breaking API changes (registry hidden, `unpause` renamed, getter for remaining time) belong in a documented major.
  - Done: `CHANGELOG.md` targets 2.0.0 (decision logged 2026-12-20). The `supertimeout.js` header comment, its `VERSION` constant, and the first line of `supertimeout.d.ts` said `2.0.0-dev` until release; all three were changed to `2.0.0` on 2026-12-22, and the changelog entry got its date.

- [x] **CDN / install story**
  - Replace the README's moving `@main` CDN URL with a version-pinned URL for each stable release (jsDelivr npm or a Git tag).
  - Document each release's API and supported browsers alongside its install instructions.
  - Demos now load the local `./supertimeout.js` (updated `supertimeout_example.html` and `superinterval_example.html`); switch to `dist/` if/when a build step is added.
  - Progress (2026-12-20): the README no longer offers a CDN link, warns against `@main`, says a version-pinned link comes with the 2.0.0 release, and has an “Upgrading from 1.0” section. Still to do at release: tag `v2.0.0`, add the `@v2.0.0` CDN link, and drop the in-development version note.
  - Decided (2026-12-22, “Releases: the core as 2.0.0, the add-on with the npm package as 2.1.0”): 2.0.0 is the core alone, released as a Git tag with a version-pinned jsDelivr link and no npm package. Before tagging, the core's check page runs on the owner's Windows 7 PC and old Android phone. Each release step stays the owner's call.
  - Release edits made (2026-12-22): both README files give the `@v2.0.0` jsDelivr link, and the in-development notes are gone. **Released (2026-12-22):** the tag `v2.0.0` points to commit `2740967`, whose tests passed on Node 22, 24, and 26. The jsDelivr link in both README files delivers exactly the tagged `supertimeout.js` (sha256 `a01063a9…`), which differs from the device-tested file only in its two version strings. Each later release needs its own tag, link, and changelog entry.

- [x] **Do not leak internals on `globalThis` in the module build**
  - Script-tag build may attach `SuperTimeout`, `SuperInterval`, `SuperTimerGroup`, `pauseAllSuperTimers`, `resumeAllSuperTimers`, `unpauseAllSuperTimers`, `isSuperTimerGlobalPauseActive`, `getActiveSuperTimerCount`, `subscribeToSuperTimerGlobalPause`, `unsubscribeFromSuperTimerGlobalPause`, and their aliases `addSuperPausable` and `removeSuperPausable` to `globalThis`. The add-on's file attaches only `SuperTimeoutExtras`.
  - ESM build must export them and must not write to `globalThis` at all. *(Amended on 2026-12-22: except the hidden shared-pause property.)*
  - Decide here how two loaded copies share (or refuse to share) one registry; see the High finding in `BUG_HUNT_FINDINGS.md`.
  - Progress (2026-12-20): the script-tag file now keeps the first loaded copy (decision logged in `DESIGN_AND_DECISIONS.md`). Still open: how an ESM copy and a script copy on the same page should share timers.
  - Open (found 2026-12-22): `FrameLoop` finds the core through the hidden marker on `globalThis`. If the ESM build writes nothing there, an ESM core and `supertimeout-js/extras` cannot connect. Settle it together with the question above.
  - Decided and built in the core (2026-12-22): copies share the global pause, not the library (see `DESIGN_AND_DECISIONS.md`, “Copies share the global pause, not the library”). Nine new tests. Random comparisons, 40 steps per run: 6,000 runs of the new core against the previous one, and 12,000 runs of three connected copies against a single copy, showed no difference. Without a small random wait between steps, one of about 4,000 other runs differed, because two timers of different copies were due at the same moment and ran in another order.
  - Left for the ESM build: the exports, the warning when a 2.0.0 script loaded first, the add-on's `import` of the core, and a test that a bundler keeps the shared property.
  - Done (2026-12-23): all of these except the bundler test, which is now listed under “Ship as a real package”.

---

## 4. Tests, quality gates, and docs

Without this section, the bug fixes will regress.

- [x] **Automated tests** (Node fake timers via `node --test` in `test/supertimeout.test.js`)
  Minimum cases:
  - timeout fires once after `delay`
  - pause then resume uses leftover time (not full `delay`)
  - interval keeps the leftover to the *next* tick, then full period
  - `clear` prevents fire; `restart` after complete and after clear
  - `restart()` inside the completion callback still pause-all’s
  - callback throw does not leak list entries / does not corrupt interval `startTime`
  - pause/clear/restart inside an interval callback
  - `NaN` / `Infinity` / non-function callback
  - `remainingTime` while running vs while paused
  - pause-all / resume-all only affect live instances
  - two pause/resume cycles on the same interval (catch-up timeout then real interval)

- [x] **CI**
  - Run tests on pull requests (GitHub Actions). Lint if you add a linter.
  - Done (2026-12-20): `.github/workflows/test.yml` runs `node --test "test/**/*.test.js"` on Node 22, 24, and 26 for every push and pull request, or by hand (**Run workflow**). GitHub Actions must be enabled in the repository settings. No linter yet. It tests Node only, not browsers.

- [x] **Make the tests pass on Node 22 and 24**
  - The first CI run (run 50609979053, commit `103ef30`) **failed on Node 22 and Node 24** and passed on Node 26. In both failures, only the `node --test test/` step failed, after 7–8 s. GitHub's annotations only say “exit code 1”; the full log needs a GitHub sign-in.
  - **Cause found (2026-12-20, reproduced locally with portable Node 22.24.0 and 24.24.0):** the command, not the tests. Node 22 and 24 treat `node --test test/` as a single file named `test` and fail with `Cannot find module '…\test'` (`MODULE_NOT_FOUND`); only Node 26 expands a folder argument. All 21 tests pass on Node 22, 24, and 26 with `node --test test/supertimeout.test.js`, with plain `node --test`, and with `node --test "test/**/*.test.js"`. The fake-timer test suspect is ruled out.
  - **Done (2026-12-20):** the workflow now runs `node --test "test/**/*.test.js"` (see `DESIGN_AND_DECISIONS.md`, “Find test files with a quoted glob”). CI run 50629729266 (commit `c79fc71`) passed on Node 22, 24, and 26. The library is unchanged.
  - Done when CI is green on all three Node versions and the library behavior is unchanged (fix the test or the command, not the library, unless the library is actually wrong).

- [x] **Compatibility & environment check**
  - Verify the shipped library uses no DOM globals (`window`, `document`), runs in both Node and browsers, and stays within the `DESIGN_AND_DECISIONS.md` floor (Chrome 96 / Firefox 115).
  - Done (2026-12-20):
    - **Globals used:** `setTimeout`, `clearTimeout`, `Date`, `globalThis`, plus `performance` and `console` only behind feature checks. No `window`, `document`, `self`, `navigator`, or Node-only names. The test “the library uses no DOM or Node-only globals and runs without them” keeps it that way. (`setInterval` and `clearInterval` were also used until 2026-12-21, when `SuperInterval` moved to its own schedule.)
    - **Newest features used, with the first versions that have them:** `AggregateError` (Chrome 85 / Firefox 79, used since 2026-12-21 when several pausables throw), `#` private fields (Chrome 74 / Firefox 90), and `globalThis` (Chrome 71 / Firefox 65). Everything else is older: `class`, getters, static methods, symbol-named methods, default parameters, rest and spread, `for…of`, `Set`, `WeakMap`, `Symbol.for`, `Number.isFinite`, `Object.freeze` / `defineProperty`, and `performance.now()`. No `#` methods, `?.`, `??`, or `static` blocks. All of this is within Chrome 96 / Firefox 115.
    - **Runs in:** Node 22.24, 24.24, and 26.15 (full test suite), and in headless Chrome 159, Edge 159, and Firefox 162, both in a page and in a Web Worker, which has no `window` or `document`. Each browser run loaded the real file twice, kept the first copy, and checked pause-all, resume-all, callback arguments, and timing. Rerun on the same browsers after commit `1f209c6`, also checking `createStopped()` (including taken off its class), `start()`, the `true` / `false` returns, and the two `start()` warnings: all passed in page and worker. Rerun again after the hold model was built (own pause surviving resume-all, timers created during a global pause starting paused, `ignoreGlobalPause`, the misspelled-option error, and frozen `getPausedBy()` snapshots): all passed in page and worker. Rerun on 2026-12-21 after the interval-tick fix, adding a real-timer check that pausing inside a tick keeps a full period: all passed in page and worker. Rerun again on 2026-12-21 after `SuperInterval` moved to its own drift-corrected schedule (pausing inside a tick now keeps the real time left, so the check allows `delay` minus up to 50 ms): all passed in page and worker, with interval timing also checked in a hidden tab. Rerun again on 2026-12-21 after groups and pausables were built, adding a real-timer check of a group pause overlapping the global pause, a pausable held by both, and an `AggregateError` from two throwing pausables: all passed in page and worker. (A first run with all three browsers at once timed out waiting for Firefox; the final check ran one browser at a time.)
    - **Not tested:** the lowest Chromium floor (Chrome 96 / Samsung Internet 17) and Edge 109. Firefox 115, Chrome 109 and Chrome 106 were run on real devices on 2026-12-22 (below). The floor claim rests on the feature list above, as decided in `DESIGN_AND_DECISIONS.md` (“Verify the floor from documented feature support”). Node below 22 is not tested either. The syntax needs Node 12+, and Node below 16 uses the `Date.now()` fallback.
    - **Planned (2026-12-22):** before 2.0.0, the core's check page runs by hand on the owner's Windows 7 PC (the last Chrome, Edge and Firefox for Windows 7, expected 109, 109 and 115 ESR) and old Android phone (its Chrome, stuck at its last version). That gives the floor its first real runs; the documented-support rule stays (see “Add-on testing” in `DESIGN_AND_DECISIONS.md`). Samsung Internet 17 is covered only if a device has it, or by Chromium 96 after the owner agrees.
    - **Done on the phone (2026-12-22):** Android 6.0 with Chrome 106.0.5249.126 (model F3311), page served over the home network, `supertimeout.js` 2.0.0-dev (sha256 `eea42bcc…`). Correctness passed for loading twice, the page, and a dedicated worker, with no timing warnings. With the browser in the background for 113 s, a 1 s `SuperInterval` ticked 113 times (longest gap 1020 ms, no bursts) and a 30 s `SuperTimeout` fired at 30,018 ms. In earlier attempts, switching to another tab made Chrome reload the page on return, which loses its timers; no library can prevent that. This run was before the late-tick change below, so it is repeated.
    - **Late-tick rule changed (2026-12-22):** the first Windows 7 run (Chrome 109.0.5414.120) passed every correctness check, but in a hidden tab a 1 s `SuperInterval` fell to one tick every 2 s. The rule was changed (see “A late `SuperInterval` tick always makes up for its lateness, within the tolerance” in `DESIGN_AND_DECISIONS.md`). **Rerun with the changed file (sha256 `6599f043…`), Windows 7 SP1 (build 7601.24546), Chrome 109.0.5414.120 (64-bit, Incognito window):** all correctness checks passed. Hidden for 236 s, the 1 s `SuperInterval` ticked 61 times and the browser's own `setInterval` 33 times; both then slowed to one tick per minute, as Chrome does. **Same PC, Firefox 115.37.0esr (32-bit), the Firefox floor itself:** all correctness checks passed. Hidden for 257 s in two stretches, the 1 s `SuperInterval` ticked 257 times and the browser's own `setInterval` 150 times. **The phone again (Android 6.0, Chrome 106.0.5249.126):** all correctness checks passed. Android closed the page about 4 s after it went to the background, so this run has only 4 hidden ticks, the same as the browser's own `setInterval`; the 113 s background run above was with the earlier file. **The core's device check for 2.0.0 is complete (2026-12-22).** **Not available:** Edge is not installed on the Windows 7 PC, so Edge 109 stays untested; Samsung Internet may become possible later.

- [x] **Strip debug comments from the shipping source**
  - Long narrative comments about April 2024 experiments belong in git history or `TRIMMED.md`, not in the published library. Keep a short, accurate public comment header.

- [x] **Rewrite the README as a product page**
  - Install, exact API, what it does *not* do, browser support, versioning, license.
  - Replace “chain of timeouts” examples with patterns that survive pause-all (including the restart-in-callback case once fixed).
  - Keep the freeze/CSS/media warning near the top.
  - Done (2026-12-21): one README with a quick start, the guide, an API reference in tables (from `supertimeout.d.ts`, with return values and what throws an error), timing, browser and Node support, versioning, and the license (decision logged in `DESIGN_AND_DECISIONS.md`, “README as a product page”). “What it pauses, and what it doesn't” stays at the top. The chain example stays, with why it follows pause-all, next to new examples for repeating with `this.restart()` and for chains in a group. Every new example was run against `supertimeout.js` with Node's fake timers, and the `this.restart()` gap was also measured with real timers. Every statement the decision log requires of the README was checked to be present, and every internal link resolves. The install section stays provisional until the 2.0.0 release (pinned CDN link) and packaging (`import` / `require`).
  - Split (2026-12-22): the detailed README is now `README_IF_YOU_NEED_ALL_THE_DETAILS.md`, behind a short `README.md` for beginners (decision logged in `DESIGN_AND_DECISIONS.md`, “A short README for beginners in front of the detailed one”).

- [x] **Demos**
  - Decided (2026-12-22): `supertimeout_example.html` and `superinterval_example.html` stay as legacy pages at their addresses, because other sites link to them (see `DESIGN_AND_DECISIONS.md`, “The two demo pages stay as legacy pages”). No edge cases are added to them.
  - Done (2026-12-22): a health check of both pages, and fixes for three small flaws: no declared text encoding, tiny text on phones, and a heading that stayed at “Restarting timer #3 ...” on the timeout page. They need no changes for 2.1.0.
  - Remove or gate Google Analytics if this is a library repo, not a marketing site. *(Nothing left to do: on 2026-12-22, no file in the repository contained any analytics.)*
  - Done (2026-12-22): `older_version.html`, a prototype, moved from the root to `archive/`, so that it is not confused with the current API.

---

## 5. Performance and scale (after correctness)

- [x] **Registry operations**
  - `indexOf` + `splice` on every complete is fine for dozens of timers, not thousands.
  - If commercial use includes many timers, use a `Set` (O(1) delete) instead of an array.

- [x] **Do not pause already-paused timers twice**
  - Harmless today if pause is idempotent; keep it that way with tests after the status-enum refactor.
  - Done: the test “pausing an already-paused timer is harmless for timeouts and intervals” checks repeated `pause()`, `pauseAllSuperTimers()`, and `resume()`.

- [x] **Document concurrency limits**
  - Browsers clamp nested timer delays. Say so. This library cannot beat that.
  - Done (2026-12-21): the README's “Timer limits” section covers the nested-timer minimum (about 4 ms in browsers, 1 ms in Node), Windows lateness, hidden-tab throttling, and one callback running at a time. Measured on 2026-12-21 on Windows 11 (headless Chrome 159, Edge 159, Firefox 162, and Node 26): the about-4 ms minimum, the up-to-16 ms lateness, and hidden-tab rates of once a second, then once a minute in Chrome and Edge. The hidden tabs were background tabs opened through CDP or WebDriver BiDi, not a real hidden tab in a visible browser. Real hidden tabs were checked on 2026-12-22, on the owner's Windows 7 PC and Android phone (see “Compatibility & environment check” above). Node's 1 ms minimum and mobile browsers stopping background tabs come from the platforms' documentation, not from our measurements.

---

## Suggested order of work

1. State enum + clamp remaining time + `finally` cleanup (fixes 1–6 in section 1). *(done)*
2. Tests for those paths so they cannot regress. *(done)*
3. Hide the registry; consistent `pause` / `resume` naming; remaining-time getter. *(done)*
4. Package, license, types, changelog, local demos. *(license, changelog, local demos, types done; ESM files and `package.json` built on 2026-12-23, first npm publish open)*
5. README + CI. *(done)*
6. Groups/namespaces, clock source, freeze helper — only if the product still needs them. *(clock source done; groups and pausables built on 2026-12-21; freeze helper, now the `supertimeout-extras.js` add-on, designed and built on 2026-12-21 and 2026-12-22, frame loop included; it is released as 2.1.0, together with the first npm package)*

Until sections 1–4 are done, do not describe this as production-ready.
