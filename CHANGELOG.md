# Changelog

All notable changes to `SuperTimeout-JS` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] (targeting 2.1.0)

### Added
- `subscribeToSuperTimerGlobalPause(item)` and `unsubscribeFromSuperTimerGlobalPause(item)`: clearer names for `addSuperPausable()` and `removeSuperPausable()`. The object stays independent; it is only told when everything pauses and resumes. The old names keep working as aliases.
- `isSuperTimerGlobalPauseActive()` returns `true` while the global pause is on, that is, from `pauseAllSuperTimers()` until `resumeAllSuperTimers()`.
- `supertimeout-extras.js`, an optional browser add-on with one global, `SuperTimeoutExtras`. It has three pausables, for `subscribeToSuperTimerGlobalPause()` or `group.add()`:
  - `AllMediaAndAnimationsPausable` finds and pauses the page's playing audio and video, CSS animations and transitions, `element.animate()` animations, and SVG animations.
  - `MediaPausable` pauses one audio or video element, in the page or not.
  - `AudioContextPausable` pauses one `AudioContext`.

  They resume only what they paused, and leave alone what the app changed meanwhile. The `onResumeRefused` option tells the app when the browser refuses to resume something.
- **Experimental:** `SuperTimeoutExtras.FrameLoop`, a `requestAnimationFrame` loop that is a real super timer: it follows `pauseAllSuperTimers()`, groups, and its own `pause()`, on a page or in a dedicated Web Worker. Its callback gets `frame.delta` and `frame.runTime`, in milliseconds without any paused time. `frame.delta` is at most 100 ms unless the `maxDelta` option says otherwise. Its names and behavior may change in a minor release (2.x), as an exception to semantic versioning.
- TypeScript types for the add-on in `supertimeout-extras.d.ts` (TypeScript 4.9 or newer), for pages and for Web Worker projects.
- A copyright and license notice at the top of `supertimeout.js`, `supertimeout-extras.js`, and their type files, in a `/*!` comment, which many build tools keep. It does not replace including `LICENSE` with your copy.
- Separate copies of the library with the same major version, from 2.1.0 on, share the global pause: `pauseAllSuperTimers()` and `resumeAllSuperTimers()` reach the timers of all of them, and `getActiveSuperTimerCount()` counts them all. A group refuses a timer from another copy. This is for copies that are bundled or imported; a second script-tag copy still steps aside for the first.
- ESM files, for `import`: `supertimeout.mjs` and `supertimeout-extras.mjs`, with their TypeScript types in `supertimeout.d.mts` and `supertimeout-extras.d.mts`. They export the same names as the script-tag files define and add no visible globals. They are generated from the script-tag files, which work as before.
- An internal hook on the library's hidden load marker, for the `supertimeout-extras.js` add-on. It lets the add-on build a timer without a delay (its frame loop) that follows every pause and group like the other timers. It is not a public API and can change in any release. Existing timers behave as in 2.0.0.

## [2.0.0] - 2026-12-22

### Breaking Changes
- **Hidden timer registry:** Removed the public `listOfAllTickingSuperTimers` global array. Active timers are now tracked in a private `Set`; use `getActiveSuperTimerCount()` for read-only inspection.
- **Live `remainingTime` getter:** `remainingTime` is now a read-only getter returning live remaining milliseconds while running (clamped to `[0, delay]`), the saved leftover while paused, `delay` while idle, and `0` when completed or cleared.
- **Private instance internals:** Replaced `_`-prefixed internal methods (`_start`, `_set`, `_reset`, `_getLost`) and exposed state fields (`timeoutID`, `intervalID`, `startTime`) with `#` private fields and module-private symbols.
- **Shared base class:** `SuperInterval` no longer inherits from `SuperTimeout` (`interval instanceof SuperTimeout` is now `false`); both extend an internal `SuperTimer` base class.
- **Independent pauses:** A timer's own `pause()` and the global pause are separate holds, and a timer runs only when neither holds it. `resumeAllSuperTimers()` (and `unpauseAllSuperTimers()`) no longer resumes timers paused with their own `pause()`, and a timer's `resume()` no longer cancels a global pause.
- **The global pause lasts until it ends:** Timers created, started, or restarted between `pauseAllSuperTimers()` and `resumeAllSuperTimers()` start paused. Calling `pauseAllSuperTimers()` again during a global pause does nothing.
- **`SuperInterval` keeps its own schedule:** It no longer uses the native `setInterval`; each tick is a `setTimeout` set when the previous tick begins. A tick is due one `delay` after the previous tick was due. A late tick makes up for its lateness by at most `min(50 ms, delay / 2)`, so small timer lateness no longer adds up (Node and Firefox's own `setInterval` drift slightly, and plain chained timeouts drift badly in Chrome and Edge on Windows). Lateness beyond that pushes later ticks back, where Chrome's and Edge's own `setInterval` catches it up. After a late tick, the next one can therefore come up to 50 ms sooner than `delay` (half the delay for delays up to 100 ms). Missed ticks are never fired in a burst. Inside a late tick, `remainingTime` reads less than `delay`. Tests that use Node's `mock.timers` must advance one period at a time: a single `tick()` spanning several periods now gives one callback instead of one per period.
- **Stricter delay validation:** Non-finite numbers (`NaN`, `Infinity`, `-Infinity`) and delays above `2147483647` ms (32-bit signed timer limit) now throw an `Error`.

### Added
- `resumeAllSuperTimers()` as the consistent counterpart to `pauseAllSuperTimers()` (keeping `unpauseAllSuperTimers()` as a backward-compatible alias).
- `getActiveSuperTimerCount()` read-only helper.
- Extra constructor arguments are passed to the callback, like native `setTimeout(callback, delay, ...args)`: `new SuperTimeout(callback, delay, arg1, arg2)`. The same values are passed on every call, including after `restart()` and on every interval tick. Inside the callback, `this` is still the timer.
- `SuperTimeout.createStopped(callback, delay, ...args)` and `SuperInterval.createStopped(...)` create a timer that waits in the `"idle"` status until `.start()` is called. Pause-all, resume-all, and `getActiveSuperTimerCount()` ignore idle timers.
- `.start()` method. `.start()`, `.pause()`, and `.resume()` return `true` if they acted and `false` if the call did nothing. `.start()` on a timer that `new` already started, or on a completed or cleared one, also prints one `console.warn` per timer.
- `resume({ ignoreGlobalPause: true })` lets one timer run through the current global pause (it also releases the timer's own pause). The exception ends when that global pause ends. Unknown options and non-boolean values throw.
- `getPausedBy()` returns a frozen snapshot `{ self, global, groups }` of what holds a timer. `groups` lists the names of the groups holding it.
- Timer groups: `new SuperTimerGroup(name?)` with `add()`, `remove()`, `has()`, `pause()`, `resume()`, and the read-only `name`, `isPaused`, and `size`. A group's pause is one more independent hold, so a timer runs only when its own pause, the global pause, and all of its groups have let go. A timer may belong to several groups. A completed or cleared timer leaves the group's count but keeps its link and rejoins on `restart()` unless `remove()` removed it. `group.clearTimers()` clears the group's unfinished timers (running, paused, and idle) and returns how many it cleared; they keep their link unless `{ unlink: true }` is passed. Option errors in `resume()` and `clearTimers()` point out likely typos.
- Pausables: `addSuperPausable(item)` and `removeSuperPausable(item)` let any object with `pause()` and `resume()` follow the global pause, and `group.add(item)` adds it to a group. The library calls `pause()` when the first hold appears and `resume()` when the last one goes. If pausables throw, the rest are still handled, then the error is rethrown, or one `AggregateError` is thrown for several.
- TypeScript types in `supertimeout.d.ts` for the `<script>` globals (TypeScript 4.9 or newer). They check callback arguments against the extra constructor arguments, type `this` in callbacks as the timer, and reject misspelled options, nested groups, and timers or groups passed to `addSuperPausable()` or `removeSuperPausable()`. `types/check.ts` checks them at compile time.
- Public read-only getters `status` (`"idle" | "running" | "paused" | "cleared" | "completed"`), `delay`, and `isPaused`.
- Automated test suite in `test/supertimeout.test.js` using Node's built-in `node:test` runner and `mock.timers`.
- GitHub Actions workflow (`.github/workflows/test.yml`) that runs the tests on Node 22, 24, and 26 for every push and pull request.
- Community Source-Available License in `LICENSE`. **The license has changed since 1.0**; please read it before you upgrade.

### Fixed
- `SuperTimeout` now marks `"completed"` and delists before invoking its callback, so `this.restart()` inside the completion callback re-enlists properly.
- A throwing `SuperInterval` callback no longer corrupts `startTime` or skips interval rescheduling, because each period's timing and the next tick are set up before the callback runs. A throw stops only that tick; the interval keeps ticking, like native `setInterval`.
- Guarded `SuperInterval` catch-up `resume()` and steady ticks with a generation token so calling `pause()`, `clear()`, or `restart()` inside a callback is respected.
- Clamped `remainingTime` to `[0, delay]` on `pause()` to avoid negative delays after tab throttling or GC pauses. A paused timer with `0` left fires on the next macrotask after `resume()`.
- `SuperInterval` now starts each period when a tick begins, not when its callback finishes. After a slow callback, `remainingTime` no longer reports a full period, and pausing at that moment no longer pushes the next tick back by the callback's running time.
- Elapsed time is measured with `performance.now()` instead of `Date.now()` (with `Date.now()` as the fallback where `performance.now()` is missing), so changing the system clock no longer changes `remainingTime` or the leftover saved by `pause()`. `remainingTime` stays a whole number of milliseconds, rounded up.
- `SuperInterval` now starts each new period before its callback runs, on regular ticks and on the catch-up tick after `resume()`. Inside the callback, `remainingTime` gives the time to the next tick instead of `0`. Calling `pause()` or `pauseAllSuperTimers()` there keeps that time, so the next tick no longer fires right after resuming. A slow catch-up callback no longer shifts the ticks after it.
- `pauseAllSuperTimers()` and `resumeAllSuperTimers()` now iterate over a snapshot of active timers.
- Loading the script more than once no longer splits timers across separate registries. The first copy is kept and later copies do nothing. A later copy with a different version prints one `console.warn`.
- Updated `supertimeout_example.html` and `superinterval_example.html` to load local `./supertimeout.js` and use `getActiveSuperTimerCount()` / `resumeAllSuperTimers()`.
- The timeout demo's Clear button now checks `status` instead of `remainingTime`, so a late-firing timer is still cleared and a second click says "already cleared."

## [1.0.0] - 2024

### Added
- Initial release with `SuperTimeout`, `SuperInterval`, `pauseAllSuperTimers()`, `unpauseAllSuperTimers()`, and `listOfAllTickingSuperTimers`.
