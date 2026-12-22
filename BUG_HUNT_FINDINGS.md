# Bug Hunt Findings

Read-only review recorded on 2026-12-20. These began as potential future mishaps identified by static inspection. Several were later measured, fixed, and covered by tests; each finding notes its current status and where it is tracked.

## Findings

### High — Loading the script twice splits timer control across private registries (resolved for the script-tag file)

Each script load creates a separate `activeTimers` set, then assigns its own constructors and control functions to `globalThis`. If a timer is created using the first copy and the file is loaded again, the latest `pauseAllSuperTimers()` and `getActiveSuperTimerCount()` functions use the second copy's registry. The first timer continues running but cannot be controlled or counted by those global functions. This can happen when a page includes the library through two paths, such as a direct script tag and a bundled dependency.

Relevant code: `supertimeout.js`, registry initialization and global assignments.

Status: Resolved on 2026-12-20 for `supertimeout.js` loaded as a script. The first copy marks `globalThis` with a hidden `Symbol.for("SuperTimeout-JS")` property, and later copies return without touching the globals. A later copy with a different version prints one `console.warn`. Covered by three tests and checked with two `<script>` copies in headless Chrome 159 and Firefox 162. Still open for packaging: a future `import` build must not write to `globalThis`, so a page that mixes it with a script copy would still have two registries. Tracked in `TODO.md`, “Do not leak internals on `globalThis` in the module build.”

### Medium — The timeout demo can report a delayed timer as already completed (resolved)

The demo's Clear handler treats `remainingTime === 0` as proof that the callback completed. The getter clamps the value to zero as soon as the delay has elapsed, even if browser throttling or a busy event loop has delayed the callback. In that situation, clicking Clear can report “already complete” while leaving the callback scheduled to run.

Relevant code: `supertimeout_example.html`, `myClearFunction()`; `supertimeout.js`, `remainingTime` getter.

Status: Resolved on 2026-12-20. `myClearFunction()` now checks `status === "completed"` (and `"cleared"`, so a second click no longer says “already complete”). This was checked with a fake-timer run of the demo script.

### Medium — Slow interval callbacks can make `remainingTime` disagree with the next scheduled tick (resolved)

After each interval callback, the library resets its elapsed-time baseline to the callback's completion time. The native interval continues on its own schedule. If a callback takes as long as, or longer than, the interval delay, the next tick may be due soon after the callback returns while `remainingTime` reports nearly a full period. Pausing and resuming at that point can delay the next tick further.

Relevant code: `supertimeout.js`, `[kBeginTick]()` (formerly `kOnTickFinally()`) and `SuperInterval`'s `[kSchedule]()` (a native `setInterval()` callback until 2026-12-21).

Status: Confirmed by measurement, then resolved on 2026-12-20. Node 26.15, headless Chrome 159, headless Edge 159 and headless Firefox 162 all measure the next native tick from when the callback **starts**. Before the fix, with a 100 ms interval:

| Callback time | `remainingTime` says | Real time to next tick |
|---|---|---|
| 80 ms | 100 ms | about 20 ms |
| 150 ms | 100 ms | 0 ms (tick due right away) |

Fix: `SuperInterval` now records the period start when a tick begins (`kOnTickFinally()` received the tick's start time; since 2026-12-21 the hook is `[kBeginTick]()` and runs before the callback). Rerunning the same check in all four engines, `remainingTime` right after a slow tick is within about 2 ms of the real time to the next tick (20 ms after an 80 ms callback, 0 ms after a 150 ms one). The test “SuperInterval remainingTime after a slow callback counts from when the tick started” covers it.

Remaining cases (both resolved):

- **A tick that fires late.** For example, it runs right after an over-long callback. The engines then disagree on how to time the following tick. Node and Firefox time it `delay` ms from the late tick, which matches the library. Chrome and Edge keep the original 100 ms grid, so the following tick comes sooner (measured about 34–64 ms instead of 100 ms). In Chromium, `remainingTime` right after a late tick can therefore overestimate by up to the lateness. Only a library-managed schedule, such as chained `setTimeout`s instead of `setInterval`, would make this the same in every engine. **Resolved on 2026-12-21:** `SuperInterval` keeps its own schedule with drift correction and a `min(50 ms, delay / 2)` tolerance (see `DESIGN_AND_DECISIONS.md`, “`SuperInterval` keeps its own schedule, with drift correction and a `min(50 ms, delay / 2)` tolerance”, for the decision and the measurements behind it). Plain chained `setTimeout`s were measured first and rejected, because they drifted badly in Chrome and Edge on Windows. With the built library, in headless Chrome 159, Edge 159, and Firefox 162 on Windows 11, in a page and in a Web Worker:
  - Over 60 s, a 100 ms `SuperInterval` ticked 599–600 times with at most 2.7 ms of drift, matching Chrome's and Edge's native `setInterval` and removing Firefox's native drift (about 170 ms).
  - After a 250 ms callback, the next tick came 99–116 ms later in every engine. After a 150 ms callback, the tick that follows is about 50 ms late, right at the tolerance: Chrome and Edge restarted the schedule (103–113 ms), and Firefox's precise timers once landed just inside it and caught up (49 ms), as the rule says. *(Measured under the rule of 2026-12-21. Since 2026-12-22, such a late tick also makes up 50 ms; see the next finding.)*
  - `remainingTime` read inside a tick was within 17 ms of when the next tick really came in Chrome and Edge (median 6–8 ms, the Windows timer granularity), and within 8 ms in Firefox (median 0).
  - In a hidden tab (150 s), the library's tick counts matched native `setInterval` every 30 s in all three browsers, including Chrome's and Edge's drop to one tick per minute. *(Corrected on 2026-12-22: this held only for the one interval measured. See the next finding.)*

  Six tests cover it, simulating late ticks with Node's fake timers.
- **The catch-up tick after `resume()`.** The library starts a fresh native interval when the catch-up callback finishes, so a slow catch-up callback shifts every later tick by its running time. `remainingTime` stays accurate there, but the schedule differs from an interval that was never paused. **Resolved on 2026-12-21:** the native interval now starts when the catch-up tick begins, before its callback (see the next finding). Later the same day the catch-up tick joined the regular tick path of the library's own schedule. The test “a slow catch-up callback does not shift the ticks after it” covers it.

These measurements were not repeated on browser versions near the floor. The library's device checks passed on Chrome 106, Chrome 109, and Firefox 115 on 2026-12-22 (see `TODO.md`, “Compatibility & environment check”); Chrome 96 has not been run.

### Medium — In a hidden tab, an interval could skip every other wake-up (resolved)

Found 2026-12-22 on the owner's Windows 7 PC with Chrome 109.0.5414.120. In a hidden tab, a 1000 ms `SuperInterval` ran at its rate for about 45 s and then every 2 s, until Chrome slowed the tab to one tick per minute.

Cause: Chrome and Edge wake a hidden tab's timers on a fixed beat, once a second and later once a minute. A tick more than 50 ms late used to restart the schedule with a full `delay` from when it ran. A tick that ran a few ms after a beat was then due a few ms after the next beat, missed it, and waited for the one after. Measured with ten intervals started 100 ms apart, 54 s in a hidden tab, headless on Windows 11: mostly 52 ticks in Chrome 159 against 55 for native `setInterval`, and 48–49 in Edge 159 against 54. In a simulated strict beat, a 1000 ms interval, and a 60 s interval on the once-a-minute beat, ran at half rate. Firefox 162 did not show it.

Relevant code: `supertimeout.js`, `[kBeginTick]()`.

Status: Fixed on 2026-12-22. A late tick now always makes up for its lateness, by at most `min(50 ms, delay / 2)` (see `DESIGN_AND_DECISIONS.md`, “A late `SuperInterval` tick always makes up for its lateness, within the tolerance”). The same measurement gave 44 ticks against 44 native in Chrome 159 and Edge 159 over 44 s. Five new tests cover the rule, the hidden-tab beats, and a busy page. Rerun on the same Windows 7 PC with Chrome 109.0.5414.120, 236 s in a hidden tab: 61 ticks, against 33 for the browser's own `setInterval` started at the same moment, which itself ran every 2 s until the slowdown to one tick per minute.

### Medium — Pausing inside an interval callback saved 0 ms, so the next tick came a period early (resolved)

Found 2026-12-20 while building the hold model. `SuperInterval` moved the start of each period only after a tick's callback finished. Inside the callback, the old period had just used up its delay. So `remainingTime` read `0`, and `this.pause()` or `pauseAllSuperTimers()` called from the callback saved 0 ms left. After resuming, a tick fired about 1 ms later instead of a full period later. This happened for regular ticks and for the catch-up tick after `resume()`. The code before and after the hold model behaved the same, and no test covered it.

Relevant code: `supertimeout.js`, `SuperInterval`'s `[kSchedule]()` and `[kBeginTick]()` (formerly `kOnTickFinally` / `kOnCatchupFinally`; the catch-up hook `[kBeginPeriodAfterCatchup]()` was removed on 2026-12-21 when the catch-up tick joined the regular path).

Status: Resolved on 2026-12-21, as proposed in `INTERVAL_TICK_FIX_PROPOSAL.md`. The new period now starts before the callback runs, and for the catch-up tick the native interval starts before the callback too. Measured with a 100 ms interval in Node's fake timers:
- inside a regular or catch-up tick, `remainingTime` now reads 100, not 0;
- after pausing there and resuming, the next tick comes 100 ms later, not 1 ms.

In headless Chrome 159, Edge 159, and Firefox 162, in both a page and a Web Worker, a 120 ms interval paused inside its tick read 120 inside the callback, and its next tick came 119–134 ms after `resume()`. Four new tests cover it. The existing tests for throwing callbacks and for `pause()`, `clear()`, and `restart()` inside the catch-up callback are unchanged and pass.

### Low — README describes `remainingTime` as a paused-time snapshot (resolved)

The README says `remainingTime` is the value “at the moment of pausing,” but the implementation returns a live countdown while running. Consumers following the README may misunderstand the property's behavior.

Relevant code: `README.md`, Properties section; `supertimeout.js`, `remainingTime` getter.

Status: Resolved in commit `b96d975`. The README now says `remainingTime` updates while running and stays fixed while paused.

### Release risk — CDN URL tracks the moving `main` branch

The README's CDN example points at `@main`. Consumers can receive source changes without changing their URL, making deployed behavior hard to pin or reproduce. The existing TODO already calls for pinning a release version.

Relevant code: `README.md`, Installation section; `TODO.md`, CDN / install story.

Status: Mitigated on 2026-12-20. The 2.0 commits are already on `main`, so `@main` users now receive the breaking `2.0.0-dev` code. The README no longer offers a CDN link until 2.0.0 is released, warns against `@main`, and explains how to upgrade. Pages that already use `@main` cannot be fixed from this repository; the README tells their owners what to change. **Resolved on 2026-12-22:** `v2.0.0` is tagged, and both README files link that fixed version on jsDelivr. Tracked in `TODO.md`, “CDN / install story.”

### Known risk — Wall-clock adjustments can distort elapsed-time calculations (resolved)

The implementation uses `Date.now()` for elapsed-time math. If the system clock moves forward or backward, the calculated remaining time can be distorted. The TODO already records evaluating `performance.now()` and documenting background-tab behavior.

Relevant code: `supertimeout.js`, `remainingTime`, `kStart()`, and `resume()`; `TODO.md`, Clock source.

Status: Resolved on 2026-12-20. Elapsed time now comes from `performance.now()`, which the system clock does not move. `Date.now()` is used only where `performance.now()` is missing. The test “changing the system clock does not change remainingTime or the paused leftover” moves the wall clock an hour forward and back while timers run and pause.

## Review scope

This record came from static inspection. No files other than this findings record were changed, and the test suite was not run. Status lines were added on 2026-12-20 during a documentation sync, and updated as findings were fixed. The resolved findings are now covered by tests: loading the script twice, slow interval callbacks, system-clock changes, pausing inside an interval tick, the slow catch-up callback, late ticks, and the beat of a hidden tab.
