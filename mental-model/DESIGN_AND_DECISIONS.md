# Design and decisions

This file records **choices we have made** and the **compatibility policy** they must satisfy. Task tracking lives in `TODO.md`. Do not move resolved tasks here; move the *reason* we chose one option over another.

---

## Compatibility policy

Prefer **backward compatibility for as long as possible**. New features and refactors should keep working on the same class of machines the library already aimed at, unless we explicitly accept a break.

Every change and addition must be evaluated against these two floors:

1. **A Windows 7 PC that received the latest updates available for it**
2. **Android 6.0** (Marshmallow, API 23)

**Exception — Internet Explorer does not concern this project.** Do not support IE (including IE11 on Windows 7). Do not polyfill for it, test on it, or treat “this would break IE” as a compatibility loss. Windows 7 still counts, via Chrome 109, Edge 109, Firefox 115 ESR, and Opera 95.

“Could run” means: the last version of that browser that still officially supported the OS (or, if a current line still supports it, the last version before support was dropped). It does **not** mean “whatever is current on a modern PC.”

If a modernization task would **sacrifice** that compatibility, the AI agent must **not** silently do it. The agent must act as an advisor and supply enough information to weigh gains against losses (see [When compatibility would be sacrificed](#when-compatibility-would-be-sacrificed)).

---

## Final browser versions on the two floors

Versions below are the last **major** lines that could still be installed and run on those operating systems. Chromium-based browsers share an engine with Chrome of the same generation; engine version is what matters for JavaScript features.

### Windows 7 (latest available Microsoft updates)

Windows 7 never shipped Chromium Edge. After updates, Microsoft’s own browser is **Internet Explorer 11**. That browser is **out of scope**. Chrome, Edge, Firefox, Opera, and Brave are user-installed and **are** in scope.

| Browser | Last version that ran on Windows 7 | Engine (approx.) | Notes |
|---|---|---|---|
| Internet Explorer | **11** | Trident | **Out of scope.** Listed only so it is not mistaken for a floor. |
| Microsoft Edge (Chromium) | **109** | Blink 109 | Last Edge for Win7/8/8.1 (Jan 2023). No further features or security updates on this OS. |
| Google Chrome | **109** | Blink 109 | Last Chrome for Win7/8/8.1 (released 10 Jan 2023). |
| Mozilla Firefox | **115** (ESR 115.x) | Gecko 115 | Last rapid-release was 115. Users were moved to **Firefox ESR 115**. Security patches continued on 115.x (e.g. 115.33.0 in Feb 2026); that ESR line is the last Firefox for Win7. |
| Opera | **95** | Blink 109 | Last Opera for Win7/8.1 (Feb 2023). |
| Brave | **1.47.x** | Blink 109 | Follows Chrome 109. |
| Safari | **5.1.7** (2012) | WebKit (obsolete) | Windows Safari was abandoned. Not a realistic target. |

### Android 6.0

| Browser | Last version that ran on Android 6.0 | Engine (approx.) | Notes |
|---|---|---|---|
| Google Chrome | **106** | Blink 106 | Chromium dropped API 23 after M106 (Sep–Oct 2022). M107+ requires Android 7. |
| Android System WebView | **106** | Blink 106 | Same Chromium cutoff as Chrome. In-app WebViews on un-updated devices can be older. |
| Mozilla Firefox | **143** | Gecko 143 | Android 5–7 were supported through 143. **Firefox 144** raised the minimum to Android 8.0. |
| Samsung Internet | **17.0.x** (e.g. 17.0.8.9 / 17.0.7.34) | Blink **96** | Last Play-Store builds advertised for Android 6.0. **Older engine than Chrome 106.** |
| Opera for Android | Last Chromium-**106** build (~**72**, 2022) | Blink 106 | Follows Chrome’s min-SDK drop. Exact marketing number tracks Chromium, not desktop Opera 95. |
| Microsoft Edge (Android) | **106** | Blink 106 | Follows Chrome’s Android 6 cutoff. |
| AOSP Browser | Stock Marshmallow WebView | WebKit/Blink of the device image | Unmaintained; only relevant if Chrome was never installed. |

### Practical JS floor for this project

Until we record a different decision, treat the **feature floor** as the *weakest still-plausible engine* among browsers people actually use on those two OS versions:

| Role | Engine | Why it is the floor |
|---|---|---|
| Worst Chromium still common | **Samsung Internet 17 ≈ Chrome 96** | Android 6 Galaxy devices that never moved off Samsung Internet |
| Worst Chrome/Edge/Opera/Brave | **Chrome 106 / Edge 109** | Last Google/Microsoft Chromium on Android 6 / Windows 7 |
| Worst Firefox | **Firefox 115** | Last Firefox major on Windows 7 (Android 6 can go to 143) |
| Out of scope | **Internet Explorer (all versions)** | Does not concern this project |
| Not in the floor unless we decide otherwise | **Safari 5 for Windows** | Abandoned; current source already uses ES6 `class` |

So: **Chrome 96-level JavaScript** is the conservative Chromium bar; **Firefox 115** is the Gecko bar. Anything that needs Chrome 110+ or Firefox 116+ must be called out as a compatibility sacrifice (or limited to an optional modern build). Native `#` private fields (Chrome 74+ / Firefox 90+) and `#` private methods (Chrome 84+ / Firefox 90+) are within this floor.

---

## When compatibility would be sacrificed

If a task (syntax, APIs, build target, package format, tests-only tooling vs shipped code) would fail on Windows 7 or Android 6.0 at the **in-scope** versions in the tables above, the AI agent must **stop and advise**, not just implement. Internet Explorer is not in scope; breaking IE is not a compatibility sacrifice and does not require this briefing.

Provide at least:

1. **What would break** — which floor (Win7 / Android 6), which browser+version, which language or API feature.
2. **What we gain** — correctness, maintainability, bundle size, types, security, developer experience, etc.
3. **What we lose** — users or environments that stop working; whether the *library file* breaks or only the *toolchain*.
4. **Ways to keep both** — transpile, optional modern `dist`, feature detect, public API unchanged with private modern internals, dual packages.
5. **Reversibility** — easy to undo, or a one-way major version.
6. **Recommendation** — keep compatibility, accept a documented break, or split (legacy script vs modern module).

Do not present a single path as inevitable. The humans decide after that briefing.

**Shipped library vs development toolchain:** requiring a modern Node to *build* the project is a smaller sacrifice than requiring Chrome 120 to *run* `supertimeout.js`. Still state both clearly.

---

## Decision log

Record each accepted choice here so later work does not re-litigate it.

### 2026-11-06 — Keep backward compatibility as long as possible

- **Choice:** Evaluate every change against Windows 7 (latest available updates) and Android 6.0. Prefer not breaking the last **in-scope** browsers those OS versions can run. **Internet Explorer is an exception and does not concern this project.**
- **Why:** Commercial quality includes machines that cannot move to Windows 10+ or Android 7+. IE is not a target; the shipped file already uses ES6 `class`.
- **Consequence:** Modern syntax and APIs are allowed in *tooling* more freely than in *shipped* JS. Compatibility-breaking modernizations (other than IE) need an explicit entry in this log after an advisor briefing. Breaking IE needs neither a briefing nor a workaround.

### 2026-12-20 — Adopt Community Source-Available License

- **Choice:** Use the custom Community Source-Available License in `LICENSE` (free for individuals, schools/non-profits, and organizations with fewer than 10 people; separate Large Organization License required for 10+ person organizations).
- **Compatibility impact:** None (legal/packaging metadata only).
- **Consequence:** `package.json` should use `"license": "SEE LICENSE IN LICENSE"` rather than an SPDX open-source identifier, and redistributed/bundled copies must retain `LICENSE`.

### 2026-12-20 — Accept the 2.0.0 breaking changes and timer behavior contract

- **Choice:** Release the state-machine refactor from commit `d37047a` as semver major **2.0.0** (listed under Unreleased in `CHANGELOG.md`). That includes these breaks and behaviors:
  - **Registry hidden.** Active timers live in a module-private `Set`. The 1.0 global `listOfAllTickingSuperTimers` is removed **without an alias**. `getActiveSuperTimerCount()` is the read-only view.
  - **Naming.** `resumeAllSuperTimers()` is the primary name, matching instance `.resume()`. `unpauseAllSuperTimers()` stays as a backward-compatible alias.
  - **`remainingTime` is a read-only getter.** It counts down live while running (clamped to `[0, delay]`), holds the saved leftover while paused, equals `delay` while idle, and is `0` once completed or cleared.
  - **Explicit status.** Read-only `status` (`"idle" | "running" | "paused" | "cleared" | "completed"`; `"idle"` is internal and never seen from outside, because the constructor and `restart()` switch straight to `"running"`), `delay`, and `isPaused` getters. *(`"idle"` became visible with `createStopped()`; see “Keep auto-start, add `createStopped()` and `start()`”.)* Native handles are no longer used as lifecycle flags.
  - **Private internals.** Internal state uses `#` private fields. Shared internal hooks use module-private symbols. The `_start` / `_set` / `_reset` / `_getLost` methods and the public `timeoutID` / `intervalID` / `startTime` fields are gone.
  - **Shared base class.** `SuperTimeout` and `SuperInterval` both extend an internal `SuperTimer`. `interval instanceof SuperTimeout` is now `false`.
  - **Delay validation.** The delay must be a finite number greater than `0` and at most `2147483647` ms, and it is rounded up with `Math.ceil`. Values out of range throw an `Error`; they are not capped. `0` stays rejected, unlike native `setTimeout`.
  - **Throwing callbacks.** A throw from a `SuperTimeout` callback still leaves the timer completed and delisted. A throw from a `SuperInterval` callback stops only that tick; the interval keeps ticking, like native `setInterval`. The error still propagates.
  - **Remaining time of `0`.** If a paused timer's remaining time is `0`, it is due. It fires on the next macrotask after `resume()`.
- **Alternatives considered:**
  - Hiding state in a closure instead of using `#` fields.
  - Composition instead of a shared base class.
  - Capping delays above the 32-bit limit instead of rejecting them.
  - Exposing a read-only snapshot of the registry instead of a count.
- **Compatibility impact:** None within the floor. The shipped file uses `#` fields (Chrome 74+ / Firefox 90+), `globalThis` (Chrome 71+ / Firefox 65+), `Symbol`, `Set`, spread and `Number.isFinite`, all within Chrome 96 / Firefox 115. The API break affects 1.0 callers only.
- **Why:** It fixes the correctness bugs in `TODO.md` section 1. It also stops other code on the page from reaching into the registry and timer internals, and gives commercial users an explicit contract.
- **Consequence:**
  - Callers that read `listOfAllTickingSuperTimers`, used the `_` methods, or relied on `instanceof SuperTimeout` for intervals must migrate.
  - The version header in `supertimeout.js` reads `2.0.0-dev` until release, then `2.0.0` (confirmed in chat 2026-12-20).
  - Each script load still creates its own private registry (see `BUG_HUNT_FINDINGS.md`). That is to be settled with packaging. *(Settled for the script-tag file by the next entry.)*
  - Auto-start, callback arguments / `this`, and clock source are **not** decided by this entry. *(Callback arguments / `this`, clock source, and auto-start were decided by later entries.)*

### 2026-12-20 — When the script loads twice, the first copy wins

- **Choice:** `supertimeout.js` marks `globalThis` with a hidden, read-only `Symbol.for("SuperTimeout-JS")` property holding `{ version }`. If a later copy finds that marker, it returns without creating a registry or touching any globals, so the page keeps the first copy's classes, functions, and single registry. If the versions differ, the later copy prints one `console.warn` naming both. It only does so when `console.warn` exists.
- **Alternatives considered:**
  - A shared registry on `globalThis` used by every copy's classes.
  - Leaving the behavior as it was and documenting “load the library only once.”
- **Compatibility impact:** None within the floor. `Symbol.for`, `Object.defineProperty`, and `Object.freeze` are far older than Chrome 96 / Firefox 115.
- **Why:** Loading a second copy used to replace the globals silently and split timers across two registries, so `pauseAllSuperTimers()` missed timers created earlier. Keeping the first copy is the smallest change that removes the silent failure without committing packaging to anything.
- **Consequence:**
  - This is an approved exception to “do not change how globals are exposed until packaging is approved.”
  - When versions differ, the page silently keeps the first one, apart from the console warning, even if that is the older one.
  - `supertimeout.js` now has a `VERSION` constant next to the header comment, and both must be updated at each release.
  - The future ESM build must not write to `globalThis`, so how an ESM copy and a script copy share timers is still open and belongs to packaging.

### 2026-12-20 — Extra callback arguments, with `this` as the timer

- **Choice:** `new SuperTimeout(callback, delay, ...args)` and `new SuperInterval(callback, delay, ...args)` pass the extra arguments to the callback, like native `setTimeout` / `setInterval`. The same values (same object references) are passed on every call: after `restart()`, on every interval tick, and on the catch-up tick after `resume()`. Inside the callback, `this` stays the timer instance.
- **Alternatives considered:**
  - An options object instead of rest arguments.
  - Matching native `this` instead of binding the timer.
- **Compatibility impact:** None within the floor. Rest parameters and `Function.prototype.apply` are far older than Chrome 96 / Firefox 115. The change is additive: callers that pass no extra arguments see no difference, and 1.0 code that passed extra arguments had them silently ignored.
- **Why:** The README presents `SuperTimeout` as a drop-in for `setTimeout`, so converted code like `setTimeout(fn, ms, a, b)` should not silently lose its arguments. Keeping `this` as the timer preserves the documented `this.restart()` pattern.
- **Consequence:**
  - `this` differs from native timers. The README says so.
  - Arrow-function callbacks do not get the timer as `this`.

### 2026-12-20 — Run the tests in GitHub Actions on Node 22, 24, and 26

- **Choice:** One workflow, `.github/workflows/test.yml`, runs `node --test "test/**/*.test.js"` (originally `node --test test/`; see the next entry) on every push and pull request, on the supported Node release lines 22, 24, and 26. It can also be started by hand with **Run workflow** on the Actions tab (`workflow_dispatch`). It needs no `package.json` or npm install, and it gets read-only repository permissions.
- **Alternatives considered:**
  - Testing only on the newest Node.
  - Running only on pull requests.
- **Compatibility impact:** Toolchain only. The shipped `supertimeout.js` is unchanged, and the workflow does not test browsers.
- **Why:** Regressions get flagged even when nobody runs the tests locally, including edits made on github.com.
- **Consequence:** When a Node line reaches end of life, or a new one becomes an LTS release, update the version list in the workflow.

### 2026-12-20 — Find test files with a quoted glob

- **Choice:** The workflow runs `node --test "test/**/*.test.js"`. The quotes stay, so Node expands the pattern itself instead of the shell.
- **Alternatives considered:**
  - `node --test test/supertimeout.test.js`: runs exactly one file, but every new test file has to be added by hand.
  - Plain `node --test`: Node's default discovery also runs any `.js` file inside a `test` folder, such as a future helper file.
- **Compatibility impact:** Toolchain only. Glob patterns in `--test` need Node 21 or newer, and Node 22 is the oldest version tested. The shipped `supertimeout.js` is unchanged.
- **Why:** The first CI run failed on Node 22 and 24 because only Node 26 accepts a folder argument (`node --test test/`). Node 22 and 24 looked for a file named `test` and stopped with `MODULE_NOT_FOUND` before running any test.
- **Consequence:** New test files run automatically only if they live under `test/` and end in `.test.js`.

### 2026-12-20 — Measure elapsed time with `performance.now()`

- **Choice:** Elapsed time uses `performance.now()`, falling back to `Date.now()` where it is missing. `remainingTime` is rounded up with `Math.ceil`, so it stays a whole number and is `0` only when the timer is due.
- **Alternatives considered:**
  - Keeping `Date.now()`.
  - Returning fractional `remainingTime`.
- **Compatibility impact:** None within the floor (`performance.now()` is Chrome 24+ / Firefox 15+; the fallback covers environments without it).
- **Why:** System clock changes (manual, or automatic time sync) no longer change remaining times, which now agree with the clock native timers use.
- **Consequence:** Background-tab and sleep behavior follow the browser or Node; the README says so.

### 2026-12-20 — Verify the floor from documented feature support

- **Choice:** The Chrome 96 / Firefox 115 floor is checked against documented browser support (MDN compatibility data), not by running those old browsers. Real-browser runs use current Chrome, Edge, and Firefox.
- **Alternatives considered:**
  - Running Firefox 115 ESR and an old Chromium build for each release.
- **Compatibility impact:** None. This is how the floor is checked, not a change to it.
- **Why:** The library uses a small set of long-established features, and the support data for old versions is fixed and well recorded.
- **Consequence:**
  - Bugs in specific old versions would go unnoticed.
  - Any newer feature still needs a check against the tables before it is used.

### 2026-12-20 — Keep auto-start, add `createStopped()` and `start()`

- **Choice:**
  - `new SuperTimeout(...)` and `new SuperInterval(...)` still start at once, like native timers.
  - `SuperTimeout.createStopped(callback, delay, ...args)` and `SuperInterval.createStopped(...)` take the constructor's arguments and return a timer in the `"idle"` status. Bad arguments still throw at creation.
  - Idle timers are not active: pause-all, resume-all, and `getActiveSuperTimerCount()` ignore them. `pause()` and `resume()` do nothing to them. `clear()` cancels them and `restart()` starts them.
  - `start()` starts an idle timer and does nothing in any other status.
  - `start()`, `pause()`, and `resume()` return `true` if they acted and `false` if they did nothing. `clear()` and `restart()` always act and still return nothing.
  - `start()` prints one `console.warn` per timer when the call is probably a mistake: the timer is running or paused because `new` started it, or it has completed or been cleared (the message points to `createStopped()` or `restart()`). *(Wording refined and confirmed in chat, 2026-12-20: every message reads “`X.start() was ignored: …`”. For a timer `new` started, it says “new already started this timer,” then whether it is running or which holds pause it, and the call that releases each: “its own pause()” / “resume() releases its own pause”, “the global pause” / “resumeAllSuperTimers() ends the global pause”. So a timer created during a global pause is not described as if it had run. Completed or cleared: “this timer has completed / been cleared. Use restart() to run it again.”)* A repeated `start()` on a timer started by `start()` or `restart()` stays silent. `pause()` and `resume()` never warn, because pause-all and resume-all call them on timers already in that state. *(Since the hold model was built, pause-all and resume-all no longer call the public `pause()` / `resume()`. The rule stands: pausing or resuming twice stays harmless and silent.)*
- **Alternatives considered:**
  - Keeping auto-start only and documenting `clear()` then `restart()` as the way to start later.
  - A trailing options object: ruled out, because extra constructor arguments go to the callback.
  - Options in the delay slot (`{ delay, autoStart: false }`).
  - The name `prepare()`.
  - Making `start()` required: would silently stop every existing `new SuperTimeout(...)`.
  - Throwing, or only returning `true` / `false`, when `start()` is ignored. A return value alone does not reach the caller who believes `new` creates a stopped timer, because that caller does not check it.
- **Compatibility impact:** None within the floor. Static methods, rest parameters, and `console.warn` (feature-checked) are far older than Chrome 96 / Firefox 115. The change is additive for existing callers.
- **Why:** An app can set a timer up early and start it later without the next resume-all starting it by accident.
- **Consequence:**
  - `"idle"` is now a visible status.
  - `TIMER_GROUPS_PLAN.md`'s `{ group }` constructor argument conflicts with the extra-arguments decision. `createStopped()`, then joining a group, then `start()`, is one way out, to settle when groups are taken up. *(Settled in “Timer groups: membership and lifecycle rules”: the `{ group }` option is dropped, and `group.add()` works on running timers too.)*

### 2026-12-20 — Pause only our own timers; freezing more comes through DOM-free pausables, then an optional add-on

- **Choice:**
  - The library pauses only SuperTimeouts and SuperIntervals, and the README says so near the top. The core stays DOM-free and runs in Node.
  - Freezing more of an app is planned in two later steps, both additive:
    1. **Pausables in the core (with timer groups).** Any object with `pause()` and `resume()` can join pause-all and, later, a group. The core tracks pause sources and calls `pause()` when the first source pauses it and `resume()` when the last one lets go. The rule is the same one groups use for timers, so timers and pausables share one pause model. Names and details are settled in the groups design.
    2. **An optional DOM add-on (after packaging).** A separate, browser-only file with ready-made pausables, such as media elements and `element.getAnimations()`. It handles “only resume what we paused” and a refused `play()`. It needs its own yes as a new shipped file.
- **Alternatives considered:**
  - A freeze helper inside the core library: ruled out, because it would make the core DOM-aware.
  - Building pausable hooks before the groups design: ruled out, because the two must share one pause model.
  - Staying a timer helper with no hooks or add-on.
- **Compatibility impact:** None now (documentation only). `element.getAnimations()` for the later add-on is Chrome 84+ / Firefox 75+, within the floor.
- **Why:** The project should be feature-rich, but the core must stay DOM-free and run in Node. Apps such as speakworldlanguages.app, where the library started, need to pause media and CSS animations along with timers.
- **Consequence:**
  - The groups design must cover pausables as well as timers.
  - The add-on waits for the packaging decision on shipping more than one file. *(Order reversed on 2026-12-21: the add-on comes before packaging. See “The add-on comes before packaging; it scans what it can find, wraps what it is handed, and never replaces browser built-ins”.)*

### 2026-12-20 — Pause model: independent holds, with an explicit global-pause exception

- **Choice:**
  - Pausing uses **independent holds**. Each source holds its own pause: a direct `pause()` on the timer, the global pause, and each group. A timer, or a pausable, runs only when no source holds it. `resume()`, `resumeAllSuperTimers()`, and `group.resume()` each release only their own hold.
  - **Exception:** `timer.resume({ ignoreGlobalPause: true })` releases the timer's own hold and lets it run through the current global pause. Any group pause still holds it. When the global pause ends, the exception ends too.
  - **The global pause lasts until it ends.** `pauseAllSuperTimers()` starts a global pause that lasts until `resumeAllSuperTimers()`. A timer created, started, or restarted during it starts paused, held by the global pause, like the groups plan's rule for groups.
  - **Details of the exception and the global pause:**
    - Calling `pauseAllSuperTimers()` while the global pause is already on does nothing, and existing exceptions stay.
    - The exception lasts until the current global pause ends, whatever the timer does in between (`pause()`, a plain `resume()`, `restart()`).
    - With no global pause on, `resume({ ignoreGlobalPause: true })` acts like a plain `resume()`, and nothing carries over to a later global pause.
    - A timer held only by the global pause can still be exempted, and `resume()` then returns `true`.
    - Unknown option keys and non-boolean values throw an error, so a misspelled escape hatch does not fail silently.
    - Groups and pausables get no `ignoreGlobalPause` in the first version.
  - **Build order:** the timer's own hold, the global hold, and the exception go into 2.0.0 before release. Groups and pausables come later, on top, and need their own go-ahead.
- **Alternatives considered:**
  - Holds for the global pause and groups, but a plain `timer.resume()` overriding every hold.
  - A global pause that only pauses the timers existing at that moment (the behavior at the time), so timers created afterwards run.
  - “Last call wins”: any pause pauses and any resume resumes. This was the behavior of 1.0 and of 2.0.0-dev until the hold model was built.
- **Compatibility impact:** None within the floor. Behavior change for callers:
  - A timer paused by its own `pause()` stays paused through `resumeAllSuperTimers()`.
  - A plain `timer.resume()` no longer cancels a global pause.
  - A timer created during a global pause no longer runs until the global pause ends (or the exception is used).
- **Why:** One predictable rule for timers, groups, the global pause, and pausables. It meets the groups plan's rule that resuming a group must not restart timers during a global pause. It also stops resume-all from undoing a widget's own pause. The exception is a deliberate, visible escape hatch for timers that must keep running during a global pause, at the cost of one extra rule to document.
- **Consequence:**
  - Implemented on 2026-12-20 for 2.0.0-dev (the timer's own hold, the global hold, the lasting global pause, and the exception), before release, so no further major version is needed.
  - Three existing tests changed when it was built: “pausing an already-paused timer is harmless for timeouts and intervals” (a plain `resume()` no longer ends the global pause), the pause-all / alias test (it no longer checks snapshot safety by replacing a timer's public `resume()`, which resume-all no longer calls), and the DOM-globals scan (so the snapshot key `self:` is not taken for the global `self`). Earlier notes said only one test would change.
  - What holds a timer is shown by `pausedBy` (next entry). The smaller groups decisions are still open in `TIMER_GROUPS_DESIGN_DISCUSSION.md`. *(All of them were settled later; see the three “Timer groups” entries below.)*

### 2026-12-20 — `pausedBy`: a frozen snapshot that names groups, with `group.has()`

- **Choice:**
  - `timer.pausedBy` (now `timer.getPausedBy()`; see Consequence) returns a read-only snapshot of what holds the timer right now: `{ self, global, groups }`, for example `{ self: false, global: true, groups: [] }`.
  - Each read returns a new snapshot, with the object and the `groups` list both frozen (`Object.freeze`). Nothing in it can change the timer's state.
  - A timer that nothing holds reports `false`, `false`, `[]`. That covers running timers (including one exempted with `ignoreGlobalPause`), idle, completed, and cleared timers.
  - `groups` lists the **names** of the groups holding the timer. A name is optional, given when the group is created: `new SuperTimerGroup("lesson")`. An unnamed group appears as `null`, and two groups may share a name.
  - Exact identity comes from the group, not the timer: `group.has(timer)` tells whoever holds the group object whether the timer belongs to it. So `lessonGroup.isPaused && lessonGroup.has(timer)` says whether that group is holding the timer.
  - `groups` exists from 2.0.0 as an empty list, so the shape does not change when groups arrive.
- **Alternatives considered:**
  - Listing the group objects themselves: exact, but anyone holding the timer could then resume a group they never owned.
  - Names only, without `has()`.
  - A count only.
- **Compatibility impact:** None within the floor (`Object.freeze`, plain arrays).
- **Why:** It describes every pause source the same way, and it is readable in logs and while debugging. It hands out no object with methods, so knowing a timer gives no power over its groups.
- **Consequence:**
  - Groups gain an optional name and a `has()` method. What `has()` counts as membership is settled separately.
  - Each call creates a new snapshot, so two snapshots are never the same object.
  - It is a method, `timer.getPausedBy()`, not a getter (decided in “Timer groups: return values, group API, pausables, and errors”).
  - Implemented on 2026-12-20 for 2.0.0-dev as `getPausedBy()`, with `groups` always empty until groups are built.

### 2026-12-20 — Timer groups: membership and lifecycle rules

- **Choice:**
  - **Joining.** `group.add(item)` and `group.remove(item)` work for timers and pausables alike. Adding a running timer to a paused group pauses it at once, so `createStopped()` is optional for groups, not required. The `{ group }` constructor option from `TIMER_GROUPS_PLAN.md` is dropped.
  - **Several groups per item.** An item may belong to several groups. Each group is one more hold, and the plan's “at most one group” limit no longer applies.
  - **Membership and memory.** A group tracks only its active members. A completed or cleared timer leaves the group's active set but remembers its groups, and rejoins them on `restart()`. So a timer restarted while its group is paused starts paused, and a group never keeps finished timers in memory. Pausables stay members until removed. *(Reopened 2026-12-21: a group also remembers its idle members, so `clearTimers()` can reach them; `has()` and `size` are unchanged. See “`group.clearTimers()`: keep links by default, …”.)*
  - **Idle timers.** A `createStopped()` timer added to a paused group stays `"idle"`. If `start()` runs while any hold exists, the timer becomes `"paused"` with its full delay left.
  - **What a held timer looks like.** `status` is `"paused"`, `isPaused` is `true`, and `remainingTime` stays fixed, whichever source holds it.
  - **Pausable contract.** The library calls a pausable's `pause()` only when its first hold appears and `resume()` only when its last hold goes, so the object never sees nested calls.
  - **Loading the script twice.** The first loaded copy wins (logged decision), so groups and pausables live in the first copy's registry. How an ESM copy and a script-tag copy share them belongs to packaging.
- **Alternatives considered:**
  - The plan's one-group limit.
  - A group keeping every timer it ever had.
  - Requiring `createStopped()` before joining a group.
- **Compatibility impact:** None within the floor. Implemented on 2026-12-21.
- **Why:** These rules follow from independent holds. They keep groups cheap in memory and meet the plan's rule for timers restarted while their group is paused.
- **Consequence:** The remaining API rules are in the next entry.

### 2026-12-20 — Timer groups: return values, group API, pausables, and errors

- **Choice:**
  - **Return values.** `true` means the call changed the timer's pause controls. Normally that is by adding or releasing this source's hold, for example `pause()` adding the timer's own hold while the global pause holds it. With `resume({ ignoreGlobalPause: true })`, it can also be by creating the current-pause exception. `false` means nothing changed. A `true` does not say the timer is running; `status` and `getPausedBy()` show that. `group.pause()` and `group.resume()` follow the same rule for the group's own hold.
  - **`start()` inside a hold** returns `true`, because the timer left `"idle"`, even though it is now `"paused"`.
  - **`group.size`** counts the group's currently active members, timers and pausables together.
  - **`add()` / `remove()`** return `true` if membership changed and `false` if it was already that way. Adding an item that is already a member does nothing.
  - **`add()` validation.** It accepts a SuperTimeout or SuperInterval, or an object with callable `pause()` and `resume()` methods. It throws for anything else, and explicitly for groups, so groups cannot be nested by accident. Deliberate nesting can be designed later.
  - **Global pausables.** `addSuperPausable(obj)` and `removeSuperPausable(obj)` are the planned names, if the new globals are approved (see Consequence). A pausable added during a global pause is registered and its `pause()` is called at once. Pausables are not counted by `getActiveSuperTimerCount()`.
  - **Errors.** The library updates its own hold and membership records before calling any user `pause()` / `resume()`, then carries on with the rest. If one pausable throws, its original error is rethrown. If several throw, one `AggregateError` holding all of them is thrown. The docs must say:
    - after a throw, the library's records are consistent, but the thrower's own state may be unknown;
    - a failed `add()` can throw while leaving the item registered.
  - **`getPausedBy()`** is a method, not a getter, as JavaScript's own snapshots are (`getBoundingClientRect()`, `getAnimations()`).
  - **`group.clearTimers()`** is the reserved name for cancelling a group's timers, kept apart from a `Set`-style “empty the group.” The feature itself is deferred. When it is built, its membership rule must be settled; for example, whether cleared timers keep their group link for a later `restart()`, as a plain `timer.clear()` does. *(Settled and built on 2026-12-21: see “`group.clearTimers()`: keep links by default, `{ unlink: true }` to drop them; groups also remember idle members.”)*
- **Alternatives considered:**
  - `true` meaning only “this source's hold changed.” That missed the exception case.
  - `group.clear()`, which would mean two different things.
  - Unprefixed global names (`addPausable`), which could clash with other libraries.
  - Always throwing `AggregateError`, or only the first error.
  - A `pausedBy` getter returning a new object on every read.
- **Compatibility impact:** None within the floor (`AggregateError` is Chrome 85 / Firefox 79). Implemented on 2026-12-21.
- **Why:** These rules make every boolean mean the same thing, keep group names from suggesting `Set` behavior they don't have, and lose no error.
- **Consequence:**
  - Implementation needs its own go-ahead.
  - `has()` and the new globals are settled in the next entry.

### 2026-12-20 — Timer groups: `has()` means active membership; three new globals

- **Choice:**
  - **`group.has(item)`** is `true` only for the group's currently active members, the same ones `group.size` counts, as with a JavaScript `Set`. A completed or cleared timer gives `false` until `restart()` rejoins it.
  - **`group.remove(timer)`** also works on such a timer. It forgets the remembered link so that `restart()` will not rejoin the group, and returns `true`. The docs must say that `has()` can be `false` while `remove()` returns `true`.
  - **New globals**, approved under the AGENTS.md rule on how globals are exposed: `SuperTimerGroup`, `addSuperPausable`, and `removeSuperPausable`. The script-tag file puts them on `globalThis` like the existing names. The later ESM build exports them instead.
- **Alternatives considered:**
  - `has()` also counting remembered links, which would make `has()` and `size` disagree.
  - Waiting with the globals until packaging.
- **Compatibility impact:** None within the floor. Implemented on 2026-12-21.
- **Why:** `has()` and `size` agree, matching `Set`. `remove()` still gives owners a way to cut a remembered link. The names follow the existing global pattern and avoid clashes.
- **Consequence:** The groups design questions in `TIMER_GROUPS_DESIGN_DISCUSSION.md` are all settled. Implementation needs its own go-ahead.

### 2026-12-21 — `SuperInterval` keeps its own schedule, with drift correction and a `min(50 ms, delay / 2)` tolerance

*(Amended on 2026-12-22: a tick later than the tolerance no longer restarts the schedule with a full `delay`; see “A late `SuperInterval` tick always makes up for its lateness, within the tolerance”. The claim below that a hidden tab's tick rate equals native was wrong in general. Refined on 2026-12-24 for early ticks; see “`remainingTime` never exceeds `delay`, even after an early tick”.)*

- **Choice:**
  - `SuperInterval` stops using the native `setInterval`. It schedules every tick with its own `setTimeout`, so `remainingTime` and pause / resume describe when the library's next tick will actually run, the same way in every engine.
  - **Due times.** Every tick has a due time: the previous tick's due time plus `delay`. The first tick, and the catch-up tick after `resume()`, are due `remainingTime` after the start or resume.
  - **Drift correction.** When a tick runs, its lateness is the time since it was due.
    - Late by **no more than the tolerance**: timer noise. The schedule stays, so the next tick is due `delay` after this tick's due time, which is `delay − lateness` after it ran.
    - Late by **more than the tolerance**: a real late tick. The schedule restarts from when the tick ran, so the next tick is due a full `delay` later and later ticks move back.
  - **Tolerance: `min(50 ms, delay / 2)`.** 50 ms is the browsers' long-task threshold: a tick held up by less than a long task is caught up, and a tick held up by a long task or more pushes later ticks back. The `delay / 2` cap keeps ticks at least half a period apart at short delays, so catching up never fires ticks back to back.
  - **When the next tick is set.** The next tick's `setTimeout` is set when a tick begins, before its callback runs. This keeps the 2026-12-21 fix for pausing inside a tick and the logged rule that a throwing callback stops only that tick.
  - **`remainingTime`** is the next due time minus now. Inside a tick that ran late but within the tolerance, it reads `delay − lateness`, not `delay`, and a pause there saves that value.
  - The tolerance is an internal constant in 2.0.0, documented in the README but not configurable. A setting could be added later without a break; a constructor option cannot, because extra constructor arguments go to the callback.
- **Alternatives considered:**
  - **Keep the native `setInterval`** and document that Chrome and Edge keep their original schedule after a late tick while Node and Firefox restart from it.
  - **Plain chained `setTimeout`s** (a tolerance of 0). Measured in headless Chrome 159 and Edge 159 on Windows 11, each tick ran about 12–16 ms late. A 100 ms interval ran 7–7.5 s behind per minute (524–530 ticks instead of 600). A 1000 ms interval fell about 45 s behind per hour. In a hidden tab it got 21–24 ticks per 30 s instead of 29–30. In Firefox 162 and Node 26, chained timing equalled their native `setInterval`.
  - **Tolerance `min(32 ms, delay / 2)`.** On a busy test page, with 40 ms of work every 120 ms, 0–4% of Chrome and Edge ticks and 2.5–10% of Firefox ticks landed more than 32 ms late, against 0–0.3% and 0% beyond 50 ms. That would bring back an estimated 1–2% drift in browsers and about 8% in Node on Windows.
  - Tolerances of 16–24 ms, too close to Windows' ~16 ms timer granularity. A fixed tolerance alone, which bunches ticks at short delays. A fraction of the delay alone, which catches up long holdups at long delays. Catching up any lateness, which is Chrome's native grid.
- **Compatibility impact:** None within the floor (`setTimeout` / `clearTimeout` only). Behavior changes for callers:
  - In Chrome and Edge, a tick more than the tolerance late now pushes later ticks back instead of being caught up.
  - In Node and Firefox, the small steady drift of their own `setInterval` goes away. With drift correction, every engine measured kept the full rate (599–600 ticks per minute at 100 ms), even Node on Windows, whose native `setInterval` gave 543.
  - `remainingTime` inside a caught-up tick reads below `delay`.
- **Why:**
  - `remainingTime` and pause / resume must describe the library's real next tick, the same in every supported engine.
  - Plain chained timeouts would have made Chrome and Edge drift badly on Windows, one of the floors.
  - Drift correction removed that drift in every engine measured. It kept a hidden tab's tick rate equal to native, and it still lets a real late tick push later ticks back, as in Node and Firefox.
  - On a quiet or lightly busy page, ticks landed at most about 17–20 ms late (Chrome, Edge and Node on Windows; Firefox about 6 ms). 50 ms leaves room for slower machines.
- **Consequence:**
  - Implemented on 2026-12-21 for 2.0.0-dev, before release, so no further major version is needed.
  - The README explains the rule, and that code needing true wall-clock time should compute it from elapsed time.
  - Six new tests simulate lateness with Node's fake timers: caught up at 49 ms, restarted at 51 ms, the `delay / 2` cap, no build-up of small lateness, a slow callback and a very late tick, and the catch-up tick after `resume()`.
  - Node's fake timers run every timer due within one `tick()` at that tick's end time, so a long `tick()` now looks like one late tick. One existing test changed to step one period at a time.
  - A timeout that runs again after its callback threw (as Node's fake timers do) is ignored: only the interval's latest timeout may tick.
  - Rerun in headless Chrome 159, Edge 159 and Firefox 162, in a page, a Web Worker and a hidden tab. The results are in `BUG_HUNT_FINDINGS.md`, which marks the late-tick case resolved.
  - Measured only on Windows 11 with headless browsers and Node 26; not on the floor browser versions, Windows 7 or Android.

### 2026-12-21 — Timer groups and pausables: the last open details

- **Choice:**
  - **The global pause and pausables.** The global pause holds timers and the pausables registered with `addSuperPausable()`. A pausable that only joined groups gets holds from its groups alone. A pausable registered during a global pause is paused at once.
  - **Adding a timer that is not active.** `group.add()` on an idle, completed, or cleared timer remembers the link and returns `true` if the link is new. `has()` and `size` count only active membership. A completed or cleared timer keeps its group links and rejoins on `restart()`, unless `remove()` removed the link. An idle timer added to a paused group stays idle; when `start()` is called under a group hold, it becomes paused with its full delay.
  - **`addSuperPausable()` / `removeSuperPausable()`** return `true` when the registration changed and `false` when it did not. Both reject timers, which already follow pause-all, and groups, so that pause-all cannot release a group owner's hold. They follow the logged error rule: the library's records are updated before any user `pause()` / `resume()` runs, the other items are still processed after a throw, a single error is rethrown as it is, and several are thrown as one `AggregateError`.
  - **Group names.** `new SuperTimerGroup(name)` accepts a string, or `null` for an unnamed group. Leaving the name out also means `null`. Any other type throws.
  - **`group.name`** is a read-only getter, set when the group is created, so the name that `getPausedBy()` reports cannot change after timers have joined.
- **Alternatives considered:**
  - The global pause holding every pausable the library knows, including those only in groups.
  - `addSuperPausable()` accepting timers or groups.
  - A writable `group.name`.
- **Compatibility impact:** None within the floor.
- **Why:** Joining the global pause stays an explicit choice, and `removeSuperPausable()` keeps one clear meaning. Rejecting groups keeps a group's pause under its owner's control. A fixed name keeps `getPausedBy()` reports stable.
- **Consequence:**
  - All groups and pausables details are settled. Implemented on 2026-12-21 for 2.0.0-dev, with 18 new tests (75 in all, passing on Node 22.24, 24.24, and 26.15).
  - Required tests:
    - a pausable held by several sources, with `pause()` running only on the first hold and `resume()` only on the last;
    - a failed `add()` that throws and leaves the item registered;
    - pausables that change membership while the pause loop and the resume loop run.
  - The README must warn that after a throw the pausable's own state may be unknown, and that `remove()` can return `true` while `has()` is `false`.

### 2026-12-21 — `group.clearTimers()`: keep links by default, `{ unlink: true }` to drop them; groups also remember idle members

- **Choice:**
  - **What it clears.** `group.clearTimers()` clears every timer of the group that has not finished: running, paused, and idle (made with `createStopped()` and not started yet), as `timer.clear()` would. Each cleared timer keeps its link to the group, so `restart()` brings it back, paused if the group is paused then.
  - **`{ unlink: true }`** also removes those links, as `group.remove(timer)` would, so `restart()` gives a timer outside the group.
  - **Groups also remember idle members.** This reopens the 2026-12-20 rule “a group tracks only its active members”: a group now also keeps a reference to each idle timer linked to it, until the timer starts, is cleared, or is removed. Completed and cleared timers are still not kept, so they keep their links even with `{ unlink: true }`. `has()` and `size` are unchanged: they count only running and paused timers, plus pausables.
  - **Pausables are not touched**, and the group's own pause stays as it was. Clearing timers and pausing the group stay separate actions.
  - **Return value.** The number of timers it cleared; `0` means it did nothing.
  - **The loop** runs over a copy of the group's timers. Clearing runs no user code, so nothing can change the group during it.
  - **Strict options, with help for likely mistakes.** These apply to `resume()` as well:
    - Anything other than an object throws.
    - A bare `true` or `false` gets a message saying to pass `{ unlink: true }` (or `{ ignoreGlobalPause: true }`) instead.
    - An unknown key throws, and a key that is close to the real one (`unLink`, `unlinked`, `ignoreGlobalPaused`) gets “did you mean …?” in the message.
    - A non-boolean value throws. The option is read only once, so a getter cannot give one value to the check and another to the call.
    - `{ unlink: false }` and `{}` mean the default.
- **Alternatives considered:**
  - Keeping links only (one rule, the same as `timer.clear()`), or removing links only.
  - Reaching only running and paused timers, which left idle timers able to run after “cancel all the group's timers.”
  - Also removing pausables, the `Set`-style “empty the group” that the reserved name was meant to avoid (a separate method such as `group.removeAll()` would be clearer, if ever wanted).
  - Ending the group's pause, or an option for it.
  - Returning `true` / `false`, nothing, or an array of the cleared timers. A way to list a group's timers would be its own read-only method.
  - Ignoring unknown option keys.
- **Compatibility impact:** None within the floor. Additive.
- **Why:** The user prefers a feature-rich API. “Cancel all the group's timers” should cover timers that have not started yet. The default matches `timer.clear()`; the option covers “this group's work is over” without the caller keeping references to every timer. Strict, helpful option errors stop a typo from silently doing the default.
- **Consequence:**
  - The README must say that completed and cleared timers keep their links even with `{ unlink: true }`.
  - Implemented on 2026-12-21 for 2.0.0-dev, with 7 new tests (82 in all, passing on Node 22.24, 24.24, and 26.15). It clears through the library's internal path, so replacing a timer's public `clear()` does not change it, as with pause-all. `resume()` and `clearTimers()` share one options check; `resume()`'s existing messages are unchanged, apart from the added hints.

### 2026-12-21 — TypeScript types: a hand-written `supertimeout.d.ts`, strict, for TypeScript 4.9 and newer

- **Choice:**
  - **Hand-written `supertimeout.d.ts`** next to `supertimeout.js`, describing the script-tag globals (no `import` / `export`). The source stays JavaScript, with no build step and no type comments added to it. An `export` form for `import` users comes with packaging.
  - **Strict types**, so mistakes show while typing:
    - Extra constructor arguments are checked against the callback's parameters, and `this` in the callback is the timer.
    - `status` is the union of its five values.
    - Options are typed objects, so misspelled keys are errors.
    - `getPausedBy()` returns a read-only snapshot whose `groups` may hold `null`.
    - `group.add()` rejects groups. `addSuperPausable()` and `removeSuperPausable()` reject timers (subclasses included) and groups. A value whose type only might be one of those (a union) is rejected too, and `any` passes. Each rejection's error message says why.
  - **Named types:** `SuperTimer` (either timer, a type only with no runtime global), `SuperTimerStatus`, `SuperPausable`, `SuperTimerPausedBy`, `SuperTimerResumeOptions`, `SuperTimerGroupClearOptions`.
  - **The runtime stays strict.** `{ ignoreGlobalPause: undefined }` still throws, although TypeScript accepts it unless a project turns on `exactOptionalPropertyTypes`. The README says so.
  - **Oldest TypeScript: 4.9**, checked on 4.9 and on the current release.
  - **`types/check.ts`** (first `test/types-check.ts`, moved the same day; see the next entry) holds code that must compile and `@ts-expect-error` lines for mistakes that must not. It runs with the TypeScript compiler through `npx`, which downloads it into npm's cache, not into the repository.
- **Alternatives considered:**
  - Converting the source to TypeScript, with a build step.
  - JSDoc comments in `supertimeout.js` with a generated `.d.ts`: more comments in the shipped file, looser types, and it still needs the compiler.
  - Looser types that accept anything with `pause()` and `resume()`, including groups and timers.
  - Loosening the runtime to accept an `undefined` option.
  - A CI step now, deferred to packaging, when TypeScript can be a proper development dependency.
- **Compatibility impact:** None for the shipped library: browsers and Node never load the `.d.ts`. Toolchain only: checking the types needs Node and npm (`npx`). TypeScript users need 4.9 or newer.
- **Why:** The user prefers a feature-rich API, and commercial users should not have to guess its shape. Hand-written types can be stricter than generated ones, with no build step before packaging is approved, and they are easy to replace if packaging adds one.
- **Consequence:**
  - Every API change must update `supertimeout.d.ts` and `types/check.ts` (rule added to `AGENTS.md`). The first line of `supertimeout.d.ts` names the version, like the `VERSION` constant.
  - Implemented on 2026-12-21 for 2.0.0-dev. The check (41 mistakes that must not compile) passes on TypeScript 4.9.5 and 7.1.2, with and without the DOM library, and with `exactOptionalPropertyTypes`. The `undefined` option case and a JavaScript file using the types were checked once by hand outside the repository.
  - Two side effects of the implementation, settled in the next entry:
    - The classes are typed as class declarations, which gives each its own identity: a timeout is not accepted as an interval, and `instanceof` narrows correctly. TypeScript does not list class declarations on `globalThis`, so `globalThis.SuperTimeout` and `window.SuperTimeout` are not typed, although the script assigns them there. The functions are typed on `globalThis`.
    - Plain `node --test` also runs `.ts` files in `test/` (seen on Node 22.24, 24.24, and 26.15). The checks first sat in a function that is never called, so that run passed and counted the file as one more test (83). The CI command (`"test/**/*.test.js"`) does not pick it up.

### 2026-12-21 — Types: keep class declarations; the type checks live in `types/check.ts`

- **Choice:**
  - **Keep the classes as class declarations** in `supertimeout.d.ts`. `globalThis.SuperTimeout` and `window.SuperTimeout` stay untyped (the README says to write `SuperTimeout` directly); the functions stay typed on `globalThis`.
  - **Move the type checks from `test/types-check.ts` to `types/check.ts`**, outside the folder that plain `node --test` searches, and drop the never-called function around them. Plain `node --test` counts 82 tests again.
- **Alternatives considered:**
  - For the globals:
    - Declaring the classes inside a type-level namespace (`SuperTimeoutJS`) and exposing them as `declare var` plus a type alias. Tested on TypeScript 4.9 and 7.1: all checks held, and `globalThis.SuperTimeout` and `window.SuperTimeout` were typed. But `SuperTimeoutJS` would compile while not existing at runtime, so using it throws a `ReferenceError`.
    - Interfaces plus an invented optional property to tell timeouts from intervals (lib.dom's style). Not tested: it puts a property that does not exist on every timer, and identity is weaker.
  - For the check file:
    - Keeping it in `test/` behind the wrapper. That makes plain `node --test` print a passing line for a file it did not check.
    - A `node:test` skip message, which would need Node's type definitions from npm.
- **Compatibility impact:** None. Types and file locations only.
- **Why:**
  - A name that compiles and then crashes is the kind of mistake the types are meant to prevent. A cast for the uncommon `window.SuperTimeout` style is the smaller cost. That cost disappears for `import` users once packaging lands.
  - Going from class declarations to the namespace form later breaks nobody, but going back would. Keeping class declarations now leaves both open.
  - A test run that reports a type check it did not do is misleading. Plain `node --test` was checked to ignore `types/` and root-level `.ts` files on Node 22.24 and 26.15.
- **Consequence:**
  - Revisit the globals question with packaging, when the types get an `export` form, or if users ask for `window.SuperTimeout`. The namespace form is tested and ready.
  - `types/` is also the natural home for the module form of the types later.

### 2026-12-21 — README as a product page: one file, and what it promises about browsers, Node, and the license

*(Amended on 2026-12-22: this README is now `README_IF_YOU_NEED_ALL_THE_DETAILS.md`, behind a short `README.md`; see “A short README for beginners in front of the detailed one”.)*

- **Choice:**
  - **One README**, holding the guide, an API reference in tables (built from `supertimeout.d.ts`, with return values and what throws), and the detailed rules. No separate `docs/` file.
  - **Browser support, as stated in the README:**
    - Chromium-based browsers with the engine of Chrome 96 or newer, naming Samsung Internet 17 and Chrome 106 on Android 6, and Chrome 109 and Edge 109 on Windows 7.
    - Firefox 115 or newer.
    - Safari 14.1 or newer, “judging by documented feature support”, with the explicit note that no version of Safari has been tested. Safari is not part of the compatibility floor above; the README only reports what the feature data says.
    - Not Internet Explorer.
    - The README says that the minimum versions come from documented feature support (MDN), names the newest features with their first versions, and says that test runs use current Chrome, Edge, and Firefox, in a page and in a Web Worker.
  - **Node, as stated in the README:** tested on Node 22, 24, and 26, with older versions untested. By feature support the file loads on Node 12 or newer, but `AggregateError` (used when several pausables throw) came in Node 15, and below Node 16 time is measured with `Date.now()`. There is no npm package yet, and the README documents no way to load the file in Node: “ways to load the library with `import` or `require` come with the package.”
  - **License summary:** “source-available, not open source”, free for individuals, schools and non-profits, and organizations with fewer than 10 people, commercial use included; larger organizations need a separate license; full terms in `LICENSE`.
  - **Size line:** “one file with no dependencies, about 23 KB before minifying” (23,277 bytes at the time).
  - **Code blocks** carry `js`, `html`, or `ts` tags.
  - **History** keeps its sentence without a link.
- **Alternatives considered:**
  - Splitting the API reference into `docs/API.md`.
  - Leaving Safari out of the README.
  - Documenting `require("./supertimeout.js")` as a way to load the script in Node before packaging.
- **Compatibility impact:** None. Documentation only; the floor itself is unchanged.
- **Why:** Commercial users need the exact API, the supported environments, and the license on one page, with every claim matching what was checked. Documenting a Node load path now would make a promise before the packaging decision.
- **Consequence:**
  - The README's support section must be updated when the floor, the newest feature used, or the tested versions change.
  - The install section stays provisional until 2.0.0 is released (pinned CDN link) and packaging lands (`import` / `require`).
  - The Node 15 note for `AggregateError` and the list of the newest features with their first versions were added while writing, and confirmed in chat afterwards (2026-12-21). The Node 15 note corrects the “Node 12” figure in `TODO.md`'s compatibility check, which covered syntax only. The versions were checked against MDN's browser-compat-data.

### 2026-12-21 — The add-on comes before packaging; it scans what it can find, wraps what it is handed, and never replaces browser built-ins

- **Choice:**
  - **Order:** the optional browser add-on is built first, and the npm package comes after it. This reverses the order in “Pause only our own timers; freezing more comes through DOM-free pausables, then an optional add-on”.
  - **Never aggressive.** The add-on never replaces or patches browser built-ins (`requestAnimationFrame`, `HTMLMediaElement.prototype.play`, the `AudioContext` constructor, and so on). The aim is the most graceful behavior: feature-rich without entering the risk zone.
  - **The page scan and the adapters are pausables** that the caller adds with `addSuperPausable()` or `group.add()`. They never hook into the core by themselves and do not need the core loaded. (Whether the frame loop follows the global pause by itself, as `SuperInterval` does, is one of the frame-loop questions.) *(Settled on 2026-12-22: it does; see “`FrameLoop` is a real super timer, through an internal core hook”.)*
  - **Things it finds by itself (scanning):** media elements in the page (`querySelectorAll('audio, video')`), everything `document.getAnimations()` returns (CSS animations, CSS transitions, `element.animate()`), and the outermost inline `<svg>` elements, through `pauseAnimations()` *(every inline `<svg>` since 2026-12-22; see “Add-on: seven rules settled by measuring real browsers”)*. The test for this category: can every existing member be found without the caller passing it in?
  - **Things it can pause only when handed them:** ready-made adapters for standard browser types: any media element, in the page or not (for example `new Audio()`), and any `AudioContext`.
  - **A pausable frame loop** (a `requestAnimationFrame` loop that leaves paused time out of its frame timing) is part of this add-on, because handling games is a primary goal. Its own details are still open. *(Settled on 2026-12-22 in the six `FrameLoop` entries below.)*
  - **Not in this add-on:**
    - `speechSynthesis`: the add-on will not try to pause it, and its source says so in a brief comment.
    - Auto-pause when the tab is hidden: left for later, if ever. If it is built, it will be yet another separate add-on.
    - Adapters for specific libraries (Howler, GSAP, Lottie): maybe later, each as its own separate add-on. Until then, README recipes. *(Settled for Howler on 2026-12-22: see “Howler gets its own add-on in 2.2.0; until then, a README recipe”.)*
    - Out of reach for any add-on: players in iframes from another site, super timers inside Web Workers, plain `setTimeout` / `setInterval`, animated GIF / WebP / APNG images, `SpeechRecognition`, and network requests.
- **Alternatives considered:**
  - Replacing browser built-ins to catch media created in JavaScript, every `AudioContext`, and every frame loop: rejected as aggressive. It changes behavior for every script on the page, only sees what is created after it loads, can clash with other libraries, and is hard to undo.
  - Documentation only for handed-in items (README recipes): every user would rewrite the tricky parts.
  - Leaving the frame loop for later: rejected because games are a primary goal. Adding it later would have been additive; shipping and then changing it would be a break, a cost the user accepted.
  - Only elements the caller passes in (the earlier `TODO.md` wording): replaced by scanning for what can be found.
- **Compatibility impact:** To be checked per feature before implementation (see “Add-on testing” below). `element.getAnimations()` is Chrome 84+ / Firefox 75+, within the floor; the add-on runs only on a page's main thread, because media, animations and `AudioContext` do not exist in Web Workers.
- **Why:** The user wants the add-on to become a useful pausing tool for games and apps, while staying graceful and never fighting the app. Scanning covers what browsers let us find; adapters cover the rest without touching built-ins.
- **Consequence:**
  - The add-on is a new shipped file; creating it still needs the owner's yes when it is built (its name is in “Add-on names” below).
  - `TODO.md`'s “only for elements the caller passes in” is superseded by this entry.

### 2026-12-21 — Add-on: resume only what it paused, and let go of anything touched

*(Refined on 2026-12-22: see “Add-on: seven rules settled by measuring real browsers”.)*

- **Choice:**
  - **Principle:** the add-on resumes only what it paused itself, and only while the item still looks as the add-on left it, with no visible sign of an outside change. If the app, the user, or the browser changes something during a hold, the add-on lets go of it and neither fights nor undoes the change. It cannot detect every change; the README states that limit.
  - **Media:** pause only if playing (`!el.paused`). During a hold, let go on `play` (only if the element is actually playing at that moment, so a late event is ignored), `emptied`, or `loadstart`. Resume only if still paused and not touched. A scanned element no longer in the page is skipped.
  - **Animations:** pause only those whose `playState` is `"running"`. Let go on `finish` or `cancel`. Resume only those still `"paused"` (calling `play()` on a finished or cancelled animation restarts it). Seeking or speed changes during a hold are not detected, and the README says so.
  - **SVG:** outermost `<svg>` only; pause only if `animationsPaused()` is `false`; unpause only if still paused and still in the page. `setCurrentTime()` during a hold is not detected (documented).
  - **`AudioContext`:** suspend only if `state` is `"running"`, so contexts the browser or app already suspended are left alone. The add-on expects and ignores the `statechange` events it causes; any other state change means let go. Never resume a `"closed"` context; unknown states (for example `"interrupted"`) mean let go.
  - **One record per item, with its own hold count.** However many paths an item arrives by (the scan, one or more adapters), it has one record. The first hold that finds it playing pauses it and marks it as paused by the add-on; later holds join. It plays again only when the last hold lets go and only if still marked; any touch clears the mark for every holder. An item not playing at the first hold is never marked and never resumed.
  - **Things started during a hold** (a new autoplay video, a new CSS animation) are left alone. The scan covers what existed when the pause began. This differs from core timers, which start paused under the global pause; the README says so, and the caller can hand a new item to an adapter, which a paused group pauses at once.
- **Alternatives considered:**
  - Watching for new items during a hold (`MutationObserver`, `animationstart`): heavier, fights the app, and partial anyway, because `element.animate()` and SVG have no such events.
  - Resuming everything the add-on touched, whatever happened since.
- **Compatibility impact:** None decided yet; the events and states used are part of the checks in “Add-on testing”.
- **Why:** Graceful behavior means never undoing what the app or the user did. The hold count mirrors the core's independent holds, so a scan and a group can share one element safely. The rules were reviewed by a second AI model (Codex) and tightened from its points.
- **Consequence:** To verify (see “Add-on testing”): whether removing a media element pauses it; nested `<svg>` and `pauseAnimations()`; the order of a quick `suspend()` then `resume()`.

### 2026-12-21 — Add-on: when the browser refuses to resume

*(Refined on 2026-12-22: see “Add-on: seven rules settled by measuring real browsers”.)*

- **Choice:**
  - **Always catch**, including errors thrown at once: `play()`, `AudioContext.resume()`, `Animation.play()` and `Animation.pause()` are all guarded.
  - **Never throw from the pausable's `resume()`.** The core rethrows pausable errors, which would make `resumeAllSuperTimers()` throw because of a browser policy, and the rejection arrives later anyway.
  - **A counter per item:** every pause or resume of an item raises it, and a result from an older pause or resume is ignored.
  - **`AbortError`:** one caused by the add-on's own newer hold is outdated and ignored; any other means the item was touched, and the add-on lets go silently.
  - **A real refusal** (such as `NotAllowedError` or `NotSupportedError`): the item stays paused, the add-on lets go (so a later hold will not resume it), and calls the optional `onResumeRefused({ item, kind, error })` on the page scan or the adapter. `kind` is `"media"`, `"audio-context"` or `"animation"`.
  - **The callback** is called inside `try` / `catch`; its errors are reported as normal uncaught errors from a separate task, not left in the promise chain. Its return value is ignored, like the return values of pausables in the core.
  - **No callback, no output:** nothing is written to the console.
  - **A pending resume is not a refusal** (an `AudioContext` not allowed to start without a user tap, buffering media). There is no timeout; the README documents it.
  - **No automatic retry.** The README shows a “tap to continue” recipe for the callback.
- **Alternatives considered:**
  - Telling the app nothing; dispatching an event on the element (intrusive and hard to discover).
  - A one-time `console.warn` when no callback is set.
  - Retrying automatically on the next user tap: a page-wide listener that could start sound at a moment the app did not choose.
  - A timeout that treats a slow resume as refused.
- **Compatibility impact:** To be checked in “Add-on testing” (the `play()` promise, `AudioContext.resume()` without a user tap, and `reportError()` if chosen for reporting callback errors).
- **Why:** A browser policy is not a bug in the app and must not crash it, while the app still needs a single place to react. Reviewed by Codex; the counter per item, guarding errors thrown at once, and the pending case came from that review.
- **Consequence:** The Node tests cover outdated results settling after a later hold, errors thrown at once, and callback errors that must not become stray promise errors.

### 2026-12-21 — Add-on: CSS animations are paused with the Animation API

*(Refined on 2026-12-22: see “Add-on: seven rules settled by measuring real browsers”.)*

- **Choice:**
  - The add-on pauses and resumes every scanned animation with `Animation.pause()` / `play()`. It never writes inline `animation-play-state` and never calls `cancel()`.
  - When a hold starts, it notes the computed `animation-play-state` that applies to each CSS animation. When resuming, a change from `running` to `paused` means the app paused it with CSS: the add-on leaves it paused and lets go. Only a change counts, because an app may run an animation through the API while its CSS says `paused`.
  - If the add-on cannot tell which value of the CSS list belongs to an animation (for example, two animations with the same name), it leaves the animation paused.
  - The README explains the override below. Its `animation-play-state` advice stays for apps that do not use the add-on, with a note not to mix the two.
- **Alternatives considered:**
  - Setting inline `animation-play-state` on elements, and the API only for the rest: it writes into the app's inline styles (frameworks can overwrite them on re-render and restart the animation mid-hold), must restore earlier values and comma lists, loses to `!important` rules, and cannot reach `::before` / `::after`, so it needs the API there anyway.
  - Undoing the override with `cancel()`: removes or restarts the animation's effect.
- **Compatibility impact:** Measured on 2026-12-21 in headless Chrome 159, Edge 159 and Firefox 162, all three identical: `document.getAnimations()` includes `::before` animations; once `pause()` and `play()` have been called on a CSS animation, `animation-play-state` no longer pauses it; a CSS pause the app sets during the add-on's hold is lost if the add-on just calls `play()`; inline `animation-play-state` on an element does not pause its `::before` animation; `finish()` on a paused animation gives `"finished"` and fires `finish`. Whether Chrome 96 and Firefox 115 behave the same is still to be checked. *(Checked on 2026-12-22 on real devices: in Chrome 106, Chrome 109, and Firefox 115, `animation-play-state` no longer controls such an animation either. Chrome 96 has not been run.)*
- **Why:** One method covers CSS animations, pseudo-elements, transitions and `element.animate()`, and it never writes into the app's styles. The override is the cost; detecting a CSS pause by its change and documenting the override keep it graceful. Reviewed by Codex, which also chose this option.
- **Consequence:** After the add-on has paused and resumed a CSS animation, the app controls that animation through the Animation API or the add-on, not `animation-play-state`.

### 2026-12-22 — Add-on names: `supertimeout-extras.js`, one `SuperTimeoutExtras` global

- **Choice:**
  - **File:** `supertimeout-extras.js`; once packaged, the entry `supertimeout-js/extras`. The README says it is browser-only, and loading it anywhere else does not throw (it looks up browser features only when used).
  - **One global namespace object, `SuperTimeoutExtras`**, with short names inside. Once packaged, the same names are named exports.
  - **Page scan:** `SuperTimeoutExtras.AllMediaAndAnimationsPausable(options)`. “All” says it finds them by itself; “animations” covers CSS animations, CSS transitions, `element.animate()` and SVG animations.
  - **Adapters:** `SuperTimeoutExtras.MediaPausable(element)` and `SuperTimeoutExtras.AudioContextPausable(context)`. They check their input by its shape, not only with `instanceof`, so elements and contexts from another window are accepted. A `SuperTimeoutExtras.AnimationPausable` can be added later without breaking anything.
  - **Refusal callback option:** `onResumeRefused({ item, kind, error })`, one object so fields can be added later.
  - **Frame loop:** `SuperTimeoutExtras.FrameLoop`, a working name to confirm with the frame loop's pausing question. “Pausable” marks wrappers around things that already exist; the loop is an active thing, like `SuperInterval`. *(Confirmed on 2026-12-22.)*
  - The core's names are not changed.
- **Alternatives considered:**
  - File names: `supertimeout-browser.js` and `supertimeout-dom.js` (technical), `supertimeout-extension.js` (confusable with browser extensions), `supertimeout-expansion.js`, `supertimeout-plus.js`, `supertimeout-pro.js` (suggests a paid edition).
  - Separate `Super…` globals like the core (`SuperFrameLoop`): “Super” alone is not recognizable as SuperTimeout-JS.
  - Long-prefix globals (`SuperTimeoutFrameLoop`): read like variants of the `SuperTimeout` class, grow long, and add a global per feature.
  - Abbreviations (`STFrameLoop`): cryptic.
  - Page scan: `PagePausable` (suggests it pauses the whole page, which the README says the library does not), `DocumentPausable` (sounds like office paperwork), `PlaybackPausable` (sounds like media only), `ScenePausable` (“HTML scene” is not a common phrase, and game developers may expect canvas or WebGL to pause), `DomPausable`, `ScanPausable`.
  - One adapter that detects the type of what it is handed: fewer names, but detection across windows needs care, and each type has its own rules to document.
- **Compatibility impact:** None (names only).
- **Why:** Script-tag use will stay important and recognition matters a lot, so the one global names the library. Inside it, names say plainly what they cover.
- **Consequence:**
  - The add-on gets its own `supertimeout-extras.d.ts` with DOM types; the core's types stay DOM-free. Once packaging is approved, the types cover both the namespace and the named exports.
  - The add-on's load behavior when it is loaded twice is decided when it is built. *(Decided on 2026-12-22: the first copy wins; see “Add-on: seven rules settled by measuring real browsers”.)*

### 2026-12-22 — Add-on testing: fakes in Node, current browsers, and the owner's Windows 7 PC and old Android phone

- **Choice:**
  - **Node tests with hand-written fakes** (media elements, `Animation`s, `AudioContext`s, `<svg>` elements, a fake `document`, a fake `requestAnimationFrame`), loaded like the core tests, with no jsdom and no npm packages, run in CI. New file `test/supertimeout-extras.test.js` (its yes is asked when building). They cover holds, marks, one record per item, the counter per item, every “touched” rule, `onResumeRefused` and its errors, overlapping holds, outdated results after a later hold, errors thrown at once, listener cleanup (listeners exist only during holds), nested `<svg>` handled once, repeated or overlapping registrations, animations replaced or removed during a hold, media reload signals, and a scanned element removed during a hold (not resumed) versus an adapter handed a detached element (still works).
  - **Automated checks in current headless Chrome, Edge and Firefox** with real media (a tiny silent WAV made in the page), real CSS animations and transitions, SVG animations and a real `AudioContext`, for predictable behavior only. They also check that the fakes match real browsers.
  - **A self-contained check page run by hand on the owner's devices:** a Windows 7 PC with the last Chrome, Edge and Firefox for Windows 7 (expected 109, 109 and 115 ESR; Firefox 115 is itself a floor version), and an old Android phone whose Chrome is stuck at its last version. The exact versions are read on the devices at test time. The page uses plain `<script>` tags (no `fetch()`, no ES modules), shows results as selectable text, and offers a copy button where the clipboard is allowed. It reaches Windows 7 as a USB copy opened as `file://`, and the phone through a small server on the development PC over the home network (GitHub Pages later, once a demo page is approved). The same visit covers the manual-only checks (autoplay refusal and tap to continue, a resume that stays pending, a real hidden tab, audio interruptions as observations) and also runs the core's check page.
  - **Chromium 96** (standing in for Samsung Internet 17) only if no device reaches that level: a build tied to the M96 release, with its build number recorded, downloaded only after the owner agrees.
  - **TypeScript:** `supertimeout-extras.d.ts`, with its public signatures checked on TypeScript 4.9 and the current release.
  - **Feature versions** (MDN data) for `getAnimations({ subtree })`, `CSSAnimation`, the `finish` and `cancel` events, `AudioContext` `suspend()` / `resume()` / `statechange`, `animationsPaused()`, and `reportError()` if it is chosen. Frame-loop checks, including `requestAnimationFrame` in Web Workers, come with the frame-loop questions. *(Settled on 2026-12-22: dedicated workers are supported and tested; see “`FrameLoop` supports dedicated Web Workers in 2.1.0”.)*
- **Alternatives considered:**
  - Following “Verify the floor from documented feature support” alone: the add-on depends on behavior (events, their order, the CSS override, refusals), which compatibility tables do not record.
  - jsdom: an npm dependency, and it does not implement real media or animation behavior.
  - Committing the browser check page and running browsers in CI now: fits better with packaging.
- **Compatibility impact:** None for the shipped files; this is how they are checked. Android System WebView stays out of scope unless decided otherwise.
- **Why:** Each layer gives different evidence: passing fakes do not prove browser behavior, and passing current browsers do not prove the floor. The owner's devices give real floor runs. Reviewed by Codex.
- **Consequence:**
  - `TODO.md` and the README say which layer each claim rests on.
  - The core keeps the documented-support rule; the device runs add real evidence for it without replacing it.

### 2026-12-22 — Releases: the core as 2.0.0, the add-on with the npm package as 2.1.0

- **Choice:**
  - The core ships as **2.0.0**: a Git tag `v2.0.0` and a version-pinned jsDelivr link, with no npm package. Before tagging, the core's check page runs on the owner's Windows 7 PC and Android phone.
  - The add-on ships later as **2.1.0**, together with the first npm package, which carries the core and the add-on.
  - Whether `FrameLoop` is labeled experimental in 2.1.0, or follows later, is decided with the frame-loop questions. *(Settled on 2026-12-22: experimental in 2.1.0; see “`FrameLoop` is experimental in 2.1.0”.)*
  - Each release step (version change, tag, push) stays the owner's call.
- **Alternatives considered:**
  - Core and add-on together as 2.0.0: one launch and one device visit, but the finished core waits for the add-on and the frame loop.
- **Compatibility impact:** None.
- **Why:** The core is built and tested and should reach users sooner. Under semantic versioning, a purely additive feature is a minor release. If the add-on needs something new from the core, that is also additive in 2.1.0.
- **Consequence:**
  - Two device visits: the core's before 2.0.0, the add-on's before 2.1.0.
  - The first npm version is 2.1.0.

### 2026-12-22 — `FrameLoop` is a real super timer, through an internal core hook

- **Choice:**
  - `SuperTimeoutExtras.FrameLoop` behaves as a super timer: its own `pause()` / `resume()`, the global pause by itself, `group.add(loop)` as a timer, `getPausedBy()`, `resume({ ignoreGlobalPause: true })`, `status`, `createStopped()` / `start()` / `clear()` / `restart()`, and it is counted by `getActiveSuperTimerCount()`. `addSuperPausable(loop)` throws, as for any timer.
  - It has no `delay` and no `remainingTime`: a frame loop has no fixed period, and made-up values would mislead.
  - **The core gains, in 2.1.0, an internal and versioned factory** on its existing hidden load marker (`Symbol.for("SuperTimeout-JS")`), and its timer base learns a delay-free mode. The base class itself is not exposed. The hook is documented as internal and unsupported for third parties. The core stays DOM-free: `requestAnimationFrame` and `cancelAnimationFrame` are supplied by the add-on through the core's existing per-kind schedule and cancel steps, and the core's existing token keeps outdated frame callbacks from running.
  - The loop is built on the core's timer base internally, so `group.add()`, which already accepts timers, works unchanged.
  - **The add-on looks up the core when the first `FrameLoop` is created**, not when its file loads, so script order does not matter. A missing or incompatible core gives a clear error at that moment. The page scan and the adapters never need the core.
  - **The name `FrameLoop` is confirmed:** it is a timer, not a wrapper, so it has no “Pausable” suffix.
- **Alternatives considered:**
  - A pausable the caller adds with `addSuperPausable()` or `group.add()`: independent of the core, but different from `SuperInterval`, easy to forget, and the core's final `resume()` would undo an app's own `pause()` of the loop.
  - A pausable that registers itself with the core when created: groups stay awkward, and it breaks the rule that the add-on never hooks into the core by itself.
  - Exposing the core's timer base class: a larger and harder-to-change promise.
  - Telling users to load the core first.
- **Compatibility impact:** None for the floor: `requestAnimationFrame` and `cancelAnimationFrame` are Chrome 24 / Edge 12 / Firefox 23 on the page (MDN data). The core change is additive and internal.
- **Why:** Games are a primary goal, and a frame loop that shares every pause and group rule with `SuperInterval` is learned once and never mixes holds. The core already had the scheduling seam. Reviewed by Codex, which also chose this behavior; its concern that cancelling assumes `clearTimeout`, and that groups refuse timers, did not hold for the core's code.
- **Consequence:**
  - Building the core change still needs the owner's go-ahead when the add-on is built. *(Given, and the core's side built, on 2026-12-22.)*
  - `FrameLoop` needs the core loaded and of a compatible version; the page scan and the adapters do not.

### 2026-12-22 — `FrameLoop`: start state

- **Choice:**
  - Like the core's timers: `new SuperTimeoutExtras.FrameLoop(callback)` starts at once, and `FrameLoop.createStopped(callback)` makes an idle loop that waits for `start()`.
  - The first callback comes on a frame the browser delivers, never during `new`, `start()` or `restart()`, and no delay before it is promised.
  - At most one frame request is ever pending; `start()` on a running loop gives the core's one-time warning and changes nothing.
  - Created or started under the global pause or in a paused group, the loop is held with no frame requested until the hold clears, following the logged timer rules. In a hidden tab it stays logically running; the hidden tab is not a hold.
  - Creating a loop where `requestAnimationFrame` or `cancelAnimationFrame` is missing throws an error that names the missing function. Only their existence is checked at creation; whether they behave correctly is what the browser and device checks cover. *(Refined on 2026-12-22: see “`FrameLoop` makes one trial frame request before the first loop”.)*
- **Alternatives considered:**
  - Stopped by default, so every loop needs `start()`: the only class in the library that would differ, and `createStopped()` already covers loops that wait for assets.
- **Compatibility impact:** None.
- **Why:** Consistent with the core and with native `requestAnimationFrame`, which schedules the next frame. Reviewed by Codex, which also chose this option and added the cases above.
- **Consequence:** None beyond the tests.

### 2026-12-22 — `FrameLoop`: the callback, `frame.delta`, `frame.runTime`, and `maxDelta`

- **Choice:**
  - The callback is called as `callback.call(loop, frame)`: `this` is the loop, and it receives one `frame` object, new for each callback and read-only in the types (not frozen at runtime), so fields can be added later.
  - **`frame.delta`:** active milliseconds since the previous callback, with every hold removed (own, global, group), then capped at `maxDelta`. It is 0 on the first callback after creation, `start()` from idle, or `restart()`, and never negative. A resume needs no special rule: the delta after it is only the running time on both sides of the hold.
  - **`frame.runTime`:** the loop's own clock, the sum of the deltas. It starts at 0 at creation, at `start()` from idle and at `restart()`, and is kept across a normal resume.
  - Measured with the `requestAnimationFrame` timestamp between frames and `performance.now()` where a hold starts or ends; tiny negative results are clamped to 0. `Date.now()` is never used. *(Refined on 2026-12-22: frame times on another clock are corrected first; see “`FrameLoop` corrects frame times that are on another clock”.)*
  - **`maxDelta` option, default 100 ms:** a delta above it is reported as `maxDelta`, so the first callback after a hidden tab or on a very slow device does not make a game jump. It must be a positive number or `Infinity`.
  - Constructors: `new FrameLoop(callback, options?)` and `FrameLoop.createStopped(callback, options?)`, with options checked strictly and typo hints, like the core's `resume()` options. No extra callback arguments.
  - Left out for now, and addable later without breaking anything: the browser's own frame timestamp and a frame counter.
  - The README explains that with a cap, `runTime` is a simulation clock that can fall behind real time, and that `maxDelta: Infinity` gives true elapsed time. It adds a recipe for fixed-step updates, because a cap alone does not make physics stable.
- **Alternatives considered:**
  - Positional arguments such as `(time, delta)`: could never grow.
  - Forcing `delta` to 0 after every resume: would drop up to a frame of real running time.
  - Cap off by default: true deltas, but games would have to remember to set it.
  - Extra callback arguments like the core's `(callback, delay, ...args)`: native `requestAnimationFrame` has none, and they cannot share the slot with an options object.
  - Clock names `time` (mistakable for the browser's timestamp), `gameTime` and `activeTime` (rejected by the owner), `playTime`, `elapsed`, `currentTime`, `total`.
- **Compatibility impact:** None.
- **Why:** One extensible object, a delta that ignores pauses, and a protective cap serve the primary audience, games. `runTime` matches the core's `"running"` status: paused time is not running time. Reviewed by Codex, which agreed on the shape, the measurement, the cap and its default.
- **Consequence:** Tests cover the resets, holds inside and across frames, the cap, and negative clamping.

### 2026-12-22 — `FrameLoop`: errors and control from inside the callback

- **Choice:**
  - `FrameLoop` follows `SuperInterval`'s rules exactly: the next frame is requested before the callback runs.
  - **A throwing callback** is not caught. The error is reported as an uncaught exception, only that callback is cut short, and the loop keeps running. The HTML standard reports exceptions from frame callbacks and keeps running the other callbacks of that frame.
  - **`pause()`, pause-all or a group pause, `clear()`, and `restart()` inside the callback** cancel the pending frame. `restart()` requests one new frame, resets `runTime`, and leaves the current `frame` object as it was. `pause()` followed by `resume()` leaves exactly one request.
  - The loop's own internal failures are never reported as callback errors.
  - The README says: at most one frame request is pending, not counting the callback that is running; a throw does not undo changes made before it; errors are reported as uncaught exceptions, with no promise about how consoles show them; a callback that throws on every frame reports an error on every frame. “What throws an error” gets a `FrameLoop` line.
- **Alternatives considered:**
  - Stopping or pausing the loop after a throw: differs from the core, and one unlucky error would silently freeze a game. An opt-in `stopOnError` option can come later if users ask.
  - Requesting the next frame after the callback: no timing benefit, and a throw would end the loop.
- **Compatibility impact:** None.
- **Why:** One rule for every recurring timer in the library. Reviewed by Codex, which agreed and supplied the README wording.
- **Consequence:** None beyond the tests and the README.

### 2026-12-22 — `FrameLoop` supports dedicated Web Workers in 2.1.0

- **Choice:**
  - `FrameLoop` works in dedicated Web Workers, documented and tested, because drawing in a worker is how older phones get the most frames per second.
  - It looks up `requestAnimationFrame` on `globalThis`, never `window`. In shared workers, service workers, and workers started by another worker in Chromium, creating a loop throws the error that names the missing function. *(Refined on 2026-12-22: in Chromium's workers started by another worker, the function exists but throws; see “`FrameLoop` makes one trial frame request before the first loop”.)*
  - A worker has its own copy of the library, so the page's `pauseAllSuperTimers()` does not reach a loop in a worker; the app sends the worker a message.
  - In a worker, creating the page scan or an adapter throws a clear error; loading the file never throws.
  - The README gets an “In a Web Worker” note.
- **Alternatives considered:**
  - Main thread only in 2.1.0: the loop would have worked in workers anyway, untested and undocumented.
- **Compatibility impact:** Within the floor, by MDN data (checked 2026-12-22): `requestAnimationFrame` and `cancelAnimationFrame` in dedicated workers are Chrome 69 (not in workers started by another worker), Edge 79, Firefox 99, Safari 16.4, Android WebView 67. `OffscreenCanvas`, which games use to draw in a worker, is Chrome 69, Firefox 105, Safari 16.4 (WebGL in Safari 17). Chrome 96 / 106 / 109 and Firefox 115 have both.
- **Why:** The owner's goal of the best frame rate on older phones; within the floor at almost no cost, because the loop never relies on `window`.
- **Consequence:** The worker case joins “Add-on testing”: headless browsers' workers, and the owner's Windows 7 PC and Android phone.

### 2026-12-22 — `FrameLoop` is experimental in 2.1.0

- **Choice:**
  - `FrameLoop` ships in 2.1.0 labeled **experimental**: its names and behavior may change in a minor release (2.x), as a documented exception to semantic versioning. The label is shown in the README, the CHANGELOG, and the type definitions (`@experimental`).
  - The label applies to `FrameLoop` only; the page scan and the adapters ship as stable.
  - Declaring it stable later is a minor release.
- **Alternatives considered:**
  - Stable in 2.1.0, after a release candidate (2.1.0-rc under npm's `next` tag) used in a real app or game: semantic versioning's own tool, with no per-feature exception.
  - Stable in 2.1.0 without a trial: a design mistake would then need 3.0 for the whole library, because the core and the add-on share one version number.
- **Compatibility impact:** None.
- **Why:** The owner's choice after weighing the options above. The loop's correctness can be tested closely, but its API shape is the part most likely to need changes once games use it, and the label keeps that from forcing a major version on the core.
- **Consequence:** Users who accept any 2.x (`^2.1.0`) may get a changed `FrameLoop` in an update; the README and CHANGELOG say so plainly.

### 2026-12-22 — A late `SuperInterval` tick always makes up for its lateness, within the tolerance

- **Choice:**
  - After a late tick, the next one is due `delay − min(lateness, tolerance)` later, with the same tolerance as before, `min(50 ms, delay / 2)`. Lateness beyond the tolerance pushes later ticks back. Missed ticks still never fire in a burst.
  - This amends the 2026-12-21 rule, under which a tick later than the tolerance was followed by a full `delay`.
  - A tick that runs slightly early keeps its place in the schedule, as before.
- **Alternatives considered:**
  - Keeping the rule and documenting the slowdown.
  - Restarting with `delay − min(50 ms, delay / 20)`: the same result in hidden tabs and less change at short delays, but a second constant, and still a jump between a tick 50 ms late and one 51 ms late.
  - Staying on the original grid, like Chrome's native `setInterval`: also handles delays such as 1500 ms, but gave gaps of 5 ms at a 100 ms delay, and about half rate at some start times.
  - Using page visibility: not possible in the core, which uses no DOM APIs.
- **Compatibility impact:** None within the floor. Behavior changes, in visible tabs too:
  - After a very late tick, the next can come up to 50 ms sooner than `delay`, or after half the delay for delays up to 100 ms. The old rule already allowed waits that short after a tick just inside the tolerance.
  - In a simulated very busy page (blocked for 120 ms in every 300 ms), a 100 ms interval kept 998 of 1000 ticks instead of 666, but 17% of the gaps were under 60 ms.
- **Why:**
  - On the owner's Windows 7 PC (Chrome 109), a 1000 ms interval in a hidden tab fell to one tick every 2 s. Chrome and Edge wake a hidden tab's timers on a fixed beat, and a full `delay` counted from just after one beat always misses the next. The measurements are in `BUG_HUNT_FINDINGS.md`.
  - One continuous rule with no new constant. Reviewed by Codex, which agreed and asked that the visible-tab change be documented as a change in behavior.
- **Consequence:**
  - Known limits: in a hidden tab, delays that are not whole seconds can still tick less often than native (1500 ms: about 74% of its ticks), and a wake-up more than 50 ms past its beat costs one beat.
  - Three tests changed and five were added.
  - The floor devices run the check page again, because the shipped file changed.

### 2026-12-22 — A short README for beginners in front of the detailed one

- **Choice:**
  - The product-page README is renamed to `README_IF_YOU_NEED_ALL_THE_DETAILS.md`. It stays the one place for the exact API, the supported environments, and the detailed rules.
  - A new, short `README.md` shows what `supertimeout.js` does to teenagers and to beginner and intermediate developers, and links to the detailed file.
  - The short page always keeps two facts: `supertimeout.js` pauses only super timers, and the license is source-available, not open source.
  - It does not promise “one file, nothing else to install”, because an optional add-on is planned for 2.1.0.
  - In this log and in `TODO.md`, “the README” in entries up to this one means the detailed file.
- **Alternatives considered:**
  - Keeping one README: about 5,400 words, too much for someone who only wants to know what the library does.
  - The shorter file name `README_ALL_THE_DETAILS.md`.
- **Compatibility impact:** None. Documentation only.
- **Why:** The owner's proposal: a brief first page for beginners, with nothing removed for readers who need the details.
- **Consequence:**
  - Outside links to sections of the old `README.md` now open the short page.
  - Changes to behavior, support, or the license are checked against both files.

### 2026-12-22 — `subscribeToPauseAllSuperTimers()` replaces the name `addSuperPausable()`

*(Renamed again on 2026-12-24, before release: see “Global pause” in the names.)*

- **Choice:**
  - From 2.1.0, the main names are `subscribeToPauseAllSuperTimers(item)` and `unsubscribeFromPauseAllSuperTimers(item)`.
  - `addSuperPausable()` and `removeSuperPausable()` keep working as aliases. All four share the same subscriptions, and an error message names the function that was called.
  - In earlier entries of this log, the old names mean the same functions.
- **Alternatives considered:**
  - Keeping `addSuperPausable`: it does not say what the object is added to, “super pausable” is not a thing of its own, and it reads twice with the add-on (`addSuperPausable(new SuperTimeoutExtras.MediaPausable(music))`).
  - `addToPauseAll`, `addToGlobalPause`: clear, but not recognizably this library's.
  - `addToPauseAllSuperTimers`: can sound as if the object were a super timer.
  - `addToPauseAllWithSuperTimers`, `makePausableWithSuperTimers`, `pauseWithSuperTimers`: “with” can suggest that the timers do the pausing.
  - `addToSuperTimerPauseManagement`: long and formal, and it sounds as if it covers groups.
  - `syncPauseWithSuperTimers`: sounds two-way.
- **Compatibility impact:** None. Two new globals, approved by the owner; nothing is removed.
- **Why:** The owner wanted a name that says the library only organizes: the media stays independent and can be paused without it. A subscriber is told when everything pauses and resumes, and can leave at any time. The name also contains `pauseAllSuperTimers`, the function it belongs to.
- **Consequence:**
  - The detailed README keeps the old names until 2.1.0 is released, because it describes 2.0.0 and links that file.

### 2026-12-22 — Add-on: seven rules settled by measuring real browsers

- **Choice:**
  1. **SVG: every inline `<svg>`, not only the outermost.** The scan goes through them in document order and skips any that already reads as paused.
  2. **Late events from before the pause are ignored.**
     - Media: `loadstart` is not used. `emptied` is ignored if the media was still loading when the pause began (`readyState` 0). A changed `src` or `srcObject` always means let go, and so does a reload seen at resume (`readyState` back to 0).
     - Animations: `finish` and `cancel` count only if `playState` is no longer `"paused"`.
  3. **CSS animations:** “cannot tell which value belongs to it, so leave it paused” applies only if the computed `animation-play-state` values changed during the pause. If nothing changed, the animation resumes.
  4. **Media with a loading error does not count as playing**, although its `paused` stays `false`.
  5. **When the add-on is loaded twice, the first copy wins**, with one console warning if the versions differ, like the core.
  6. **A refused resume is told to every pausable that held the item during that pause**, even one that let go earlier. Each distinct `onResumeRefused` callback is called once.
  7. **A late start of an `AudioContext` is taken as the add-on's own for one second.** When a new pause overtakes a resume, a context that starts running within that second is suspended again instead of let go. After it, a start is the app's. A resume counts as finished when the context's event says it runs, not when the promise settles, so its listener stays until then.
- **Alternatives considered:**
  - Keeping the logged rules as they were: each one failed in a measured case (see Why).
  - Watching `currentSrc` for changed child `<source>` elements: it also changes for a track started just before the pause, which rule 2 must resume. The `readyState` check covers the case.
  - Telling only the last pausable to let go about a refusal: an app that gave another one its callback would not hear of it.
  - No time limit for rule 7: Chrome can leave an overtaken `resume()` promise pending for good, so the add-on would later fight a start the app asked for.
- **Compatibility impact:** None known within the floor; every feature used is within it by MDN's data (checked 2026-12-22). Measured in headless Chrome 159, Edge 159, and Firefox 162 only. The floor browsers are checked at the second device visit. *(Done on 2026-12-22: every check passed on Chrome 106, Chrome 109, and Firefox 115. Chrome 96 has not been run.)*
- **Why:**
  - Rule 1: in Chrome and Edge, `pauseAnimations()` on the outer `<svg>` leaves a nested one moving, because it has a clock of its own. In Firefox they share one.
  - Rule 2: after `src = …; play(); pause()` in one task, `emptied` and `loadstart` arrive during the pause. A track started just before a menu opened would have stayed silent. `animation.cancel(); animation.play()` just before a pause has the same effect with `cancel`.
  - Rule 7: in Chrome and Firefox, an older `resume()` can take effect after a newer `suspend()` has reported success. Under random quick changes, sound played during a pause in 4 of 832 rounds before this rule and in none of 1,399 after it.
  - Reviewed by Codex, which agreed with rules 1 to 6 and suspected the race behind rule 7 from the code.
- **Consequence:**
  - If the app starts an `AudioContext` itself within that second, the add-on suspends it until the pause ends.
  - The app's own `pause()` on something the add-on already paused still gives no signal, so the add-on resumes it. The detailed README will state this limit, with the workaround of pausing again right after the resume.
  - The tests cover each rule, with stand-ins that copy the measured order of events in Chrome and in Firefox.

### 2026-12-22 — `FrameLoop` makes one trial frame request before the first loop

- **Choice:**
  - Before the first `FrameLoop` is created, the add-on requests one frame and cancels it at once. If that throws, creating the loop throws an error that says `requestAnimationFrame()` does not work here, with the browser's own message.
  - After one success the trial is not repeated.
  - That both functions exist is still checked first, at every creation.
- **Alternatives considered:**
  - Checking only that the functions exist, as logged before: see Why.
  - Letting the core undo a start whose frame request throws: more code in the core for a case the add-on can rule out first.
- **Compatibility impact:** None. On a normal page the trial frame never runs.
- **Why:** Measured in headless Chrome 159 and Edge 159: in a worker started by another worker, `requestAnimationFrame` exists but throws when called. The error came only after the core had registered the loop as running, so a broken timer stayed behind and a later `resumeAllSuperTimers()` would have thrown. In Firefox 162 such a worker can run a loop.
- **Consequence:** Chrome 106 and 109 are checked for this case at the second device visit. *(Done on 2026-12-22: both throw the clear error.)*

### 2026-12-22 — `FrameLoop` corrects frame times that are on another clock

- **Choice:**
  - `FrameLoop` still measures with the browser's frame times and `performance.now()`. If the two are more than a second apart, the add-on takes them to be on different clocks and corrects the frame times by the difference.
  - The difference used is the smallest one seen, because a callback always runs a little after its frame's time. The frames keep their own even spacing.
  - Where the two clocks agree, frame times are used exactly as the browser gives them.
- **Alternatives considered:**
  - Using `performance.now()` for every frame: simpler, but it adds the delay of each callback to `frame.delta` (up to about 17 ms on the owner's phone), and old phones are where steady frames matter most.
  - Detecting the browser by its version: fragile.
  - Documenting it: every game in a worker on such a browser would jump after each pause.
- **Compatibility impact:** Fixes a failure within the floor. In dedicated workers, Chrome 106 on Android 6 counts frame times from the device's start (measured 414,055,573 ms away from `performance.now()`). Chrome 109 on Windows 7 is right. A web platform test that Firefox took over names Chromium bug 1236113 and a fix from late 2022; the exact version was not confirmed.
- **Why:** On the owner's phone, the paused time was not left out of `frame.delta` in a worker. `maxDelta` hid most of it, so a game would have jumped by 100 ms after every pause. With the correction, the times on the same phone were within 6 ms of the clock over 20 random pauses.
- **Consequence:**
  - If a page blocks for more than a second inside a frame, the correction switches on in a good browser too. It then adds only the smallest delay seen, normally a few milliseconds, and the total stays right.
  - Clocks less than a second apart are not noticed. No browser in the floor is known to do that.

### 2026-12-22 — Copies carry `LICENSE`, and the shipped files carry a copyright notice

- **Choice:**
  - Both README files tell people who host or ship `supertimeout.js` to include `LICENSE`, which also contains the copyright notice.
  - `supertimeout.js`, `supertimeout-extras.js`, and their two type files start with a `/*!` comment: name and version, copyright line, license name, and a link to `LICENSE`. It replaces the separate `version` and `license` header lines. In a release, the link points to that version's tag.
  - The documents say that the license has changed since 1.0, but not what the earlier license was.
- **Alternatives considered:**
  - Naming the earlier license: the owner chose not to.
- **Compatibility impact:** None. Comments and documentation only.
- **Why:** Section 3 of `LICENSE` requires an unmodified copy of the license and the copyright notice with each copy, and the README files told people to host the file without saying so. Many build tools remove ordinary comments but keep those that start with `/*!`.
- **Consequence:**
  - The notice is a reminder; it does not replace including `LICENSE`.
  - The released 2.0.0 file does not change. The notice first appears in 2.1.0.
  - Whether section 3 allows the copies that npm and CDNs make is still open, for packaging.

### 2026-12-22 — The two demo pages stay as legacy pages

- **Choice:** `supertimeout_example.html` and `superinterval_example.html` keep their addresses, content, and behavior. Only small repairs are made to them.
- **Alternatives considered:**
  - Extending them with edge cases, timer groups, and the add-on, as `TODO.md` had planned.
- **Compatibility impact:** None.
- **Why:** Various sites across the web link to them, and those links must not break.
- **Consequence:** They must keep working with each new version of `supertimeout.js`, which they load from the same folder.

### 2026-12-22 — Howler gets its own add-on in 2.2.0; until then, a README recipe

- **Choice:**
  - 2.1.0 carries only the recipe in the detailed README, “Howler, GSAP, and Lottie”.
  - 2.2.0 adds a separate add-on for Howler, in a file of its own. Its names, API, and behavior are not decided yet.
  - GSAP and Lottie stay recipes.
- **Alternatives considered:**
  - Only the recipe: every user copies about 20 lines that we cannot fix later, and its limits stay (one call per `Howl`, `pause()` during a pause does not last, refused playback is not reported).
  - Adding it to `supertimeout-extras.js`: everyone would download it, also without Howler, and it goes against “The add-on comes before packaging…”, which keeps adapters for specific libraries separate.
  - Building it before 2.1.0: packaging would have to wait.
- **Compatibility impact:** None. The add-on will be additive.
- **Why:** Games are a primary goal and many web games use Howler, but the recipe covers the main need, so 2.1.0 does not have to wait.
- **Consequence:** The add-on is a new shipped file, with its own types, tests, documentation, and device check. It is designed after 2.1.0 is released.

### 2026-12-22 — The npm package is named `supertimeout-js`

- **Choice:** `supertimeout-js`, with the add-on as `supertimeout-js/extras`. If npm refuses the name, the fallback is the same name under the owner's npm account (`@account/supertimeout-js`).
- **Alternatives considered:**
  - `supertimeout`: shorter, but `super-timeout` exists, and npm blocks new names that differ from an existing one only in punctuation.
  - The name under the owner's account from the start: cannot clash, but is longer and harder to remember.
- **Compatibility impact:** None.
- **Why:** It matches the project's name; npm names must be lowercase.
- **Consequence:** The name was not taken on 2026-12-22, but nothing reserves it. Whether npm accepts it is known only at the first publish, which the owner does.

### 2026-12-22 — The package ships the script-tag file and ESM, not CommonJS

- **Choice:** Two formats: the classic script-tag file and ESM (`import`). No CommonJS build.
- **Alternatives considered:**
  - Adding CommonJS: an app that uses both `import` and `require` could get two copies of the library, and `pauseAllSuperTimers()` would reach only one copy's timers.
- **Compatibility impact:** Toolchain only; browsers are not affected. Older versions of Node that cannot `require()` an ESM file cannot load the package that way, and some test tools, such as Jest with its default settings, need extra setup.
- **Why:** Current Node versions, including the tested 22, 24, and 26, can load ESM with `require()`. Adding CommonJS later breaks nothing; removing it later would.
- **Consequence:** The detailed README says how to load the package in Node, and `require()` of the ESM file is tested on Node 22, 24, and 26 before the release.

### 2026-12-22 — Copies share the global pause, not the library

*(Amends the packaging plan in `AGENTS.md`, which said that the ESM build writes nothing to `globalThis`.)*

- **Choice:**
  1. `pauseAllSuperTimers()` and `resumeAllSuperTimers()` reach every copy of the library from 2.1.0 on with the same major version, in any loading order. A copy that loads during a global pause starts paused.
  2. Each copy keeps its own classes and groups. A timer or group from another connected copy is refused by `group.add()` and by the functions that subscribe to the global pause, with an error that says why.
  3. The copies meet at one new hidden property, `globalThis[Symbol.for("SuperTimeout-JS shared pause")]`. The ESM build adds no visible globals.
  4. `getActiveSuperTimerCount()` counts the timers of all connected copies.
  5. The add-on's ESM build gets the core with a normal `import`.
  6. Copies that cannot connect print a console warning wherever that can be detected.
  - A second script-tag copy still steps aside for the first, as before.
- **Alternatives considered:**
  - ESM writes nothing: timers split silently, and `FrameLoop` could not find an ESM core.
  - ESM only reads the script's marker: depends on loading order, and two ESM copies still split.
  - The first copy's classes serve every copy: fails when the first copy is older and lacks something that the later one exports.
  - Reusing the existing hidden marker: a 2.0.0 script that loads after an ESM copy would step aside without defining its globals, and break the page.
- **Compatibility impact:** None. No newer syntax or browser feature is used.
- **Why:** “Pause all” must mean all. Reviewed by Codex, which proposed sharing only the pause. Measured with two copies before the change: a group of one copy accepted a timer of the other, and when the group resumed, it also resumed a timer that had been paused by its own `pause()`.
- **Consequence:**
  - Later 2.x versions must keep the shape of the shared object.
  - A separate 2.0.0 copy stays unconnected. When it loads after an ESM copy, nothing can warn.
  - An object subscribed in two copies gets `pause()` and `resume()` from each.
  - Test tools that reload modules keep the shared pause, so tests should call `resumeAllSuperTimers()` when they finish.
  - The core changed after the device check. By the owner's choice, only the Android phone (Chrome 106) runs the check page again before 2.1.0, not the Windows 7 PC (Chrome 109, Firefox 115).

### 2026-12-23 — The ESM files are generated from the script-tag files

- **Choice:**
  1. `supertimeout.js`, `supertimeout-extras.js`, and their `.d.ts` files stay the only files edited by hand. `build-esm.mjs`, a Node script without dependencies, writes `supertimeout.mjs`, `supertimeout-extras.mjs`, and their `.d.mts` types from them. The generated files are committed.
  2. The script swaps only the sections between `// build-esm: start …` and `// build-esm: end …` comments, plus the wrapper's first line and the end of the file. All other code is copied as it is. It stops with an error, and writes nothing, when a marker is missing, repeated, or out of order, or when a section holds a line it does not know.
  3. The add-on reaches the core's internal hook through a hidden property on the imported `SuperTimeout` class, under `Symbol.for("SuperTimeout-JS internals")`. Only the ESM file has it. It is not a public API.
  4. An ESM copy never steps aside. It warns if a 2.0.0 script loaded first, and the ESM add-on warns if the script add-on loaded first.
  5. `package.json` has `"private": true` until the first publish, so that npm refuses to publish it.
- **Alternatives considered:**
  - A second source file kept by hand: about 900 lines of timer code twice, so a fix can be missed in one of them.
  - A bundler or a tool that parses and rewrites the code: adds dependencies, and changes more of the file than needed.
  - An underscore-named export, or a separate core file, for the hook: a visible extra export, or one more shipped file.
  - Hand-written ESM types, as Codex advised: about 320 lines twice. Generated ones pass the same checks.
- **Compatibility impact:** None. The script-tag files changed only by the marker comments. Only running the script needs Node.
- **Why:** One source keeps the two formats from drifting apart, and the owner does not have to maintain build tools. Discussed with Codex, which agreed on points 2 and 3, on generating the code, and on the warning about a 2.0.0 script, but not on generating the types.
- **Consequence:**
  - After every change to a source or `.d.ts` file, run `node build-esm.mjs`. A test fails if a generated file is out of date.
  - `test/package.test.js` also runs the existing tests on the code of the ESM files, except five that are about script loading.
  - Two copies of the add-on on one page keep separate records of what they paused. When the second is another ESM copy, or a script that loads later, nothing warns.

### 2026-12-23 — Documents for agent work live in `mental-model/`

- **Choice:** The decision log, backlog, document map, plans, and records move from the root to `mental-model/`, with their names unchanged. `AGENTS.md`, the two READMEs, and `CHANGELOG.md` stay in the root.
- **Alternatives considered:**
  - Moving `CHANGELOG.md` too: it is written for users, and the detailed README links to it.
- **Compatibility impact:** None. No code, test, or demo page refers to these documents.
- **Why:** It tidies the root, so that users see the library and its own documents first.
- **Consequence:**
  - Links from other sites to the old addresses on `main` stop working. Links to the `v2.0.0` tag are not affected.
  - Older entries and records name documents without the folder. Those texts were not changed.

### 2026-12-23 — The logo: a paused stopwatch, with separate drawings for small sizes

- **Choice:**
  1. The logo is the owner's design: a stopwatch ring with a button and a pause sign, and an orange arc. It was redrawn from a JPG and then given more character (point 2). PNG is the final format, and SVG is the source. The files are in `logo/` and `logo/source/`.
  2. The stopwatch is tilted 14° clockwise while the pause sign stays upright, and the orange arc breaks into three shrinking pieces at its end, like motion that was frozen.
  3. On the 1024 px canvas, the ring, the button, and the pause bars are 72 px thick, and every corner has a 10 px radius. The gaps that separate parts (the two ends of the orange arc, and the space under the button) are 40 px. Two gaps differ on purpose: 30 px between the orange pieces, because they belong to one arc, and 72 px between the pause bars, as wide as a bar, because it belongs to the pause symbol.
  4. The large drawing is shrunk only down to 128 px. Each smaller size has its own drawing, with whole-pixel line widths and gaps (line / gap): 64 px 5 / 4, 48 px 4 / 4, 32 px 3 / 2, 24 px 2 / 2, 16 px 2 / 2. At 64 px the arc has two loose pieces, 3 px apart. From 48 to 24 px the arc is whole and only the tilt stays. The 16 px drawing has no button, tilt, or loose pieces.
  5. The orange is always `#FF612A` (sRGB). The other parts are white on dark backgrounds and black on light ones.
- **Alternatives considered:**
  - The straight stopwatch with a whole arc and 56 px lines: clear, but closer to a standard icon.
  - Only the tilt, or the tilt and the broken arc with 56 px lines: weaker than with thicker lines.
  - Slanted pause bars: they read as `//`. A gradient: it gives up the single orange.
  - The orange measured in the JPG, `#FF6836`: its contrast on white is 2.9:1, below the 3:1 that accessibility guidelines ask for in meaningful graphics. `#FF612A` has the same hue, with 3.0:1 on white and 7.0:1 on black.
  - One drawing for all sizes: at 16 px its lines are about 1 px thick and blur, and the loose pieces run together.
- **Compatibility impact:** None.
- **Why:** The moving stopwatch and the still pause sign show what the library does. The logo stays readable from a browser tab icon to a large image, and one orange is clear on both black and white.
- **Consequence:** A new small size needs its own drawing. The logo is shown at the top of `README.md`, centered and 200 px wide, with the transparent versions: black lines in the light theme and white lines in the dark one. It is not used in the detailed README or on the demo pages.

### 2026-12-24 — Add-on: animations of removed elements are still resumed

- **Choice:** When an element is taken out of the page during a pause, `AllMediaAndAnimationsPausable` still resumes its `element.animate()` animations. The rule that skips removed items covers only scanned media elements and `<svg>` elements. The code already worked this way; the detailed README wrongly said that no removed element is resumed, and was corrected.
- **Alternatives considered:**
  - Skipping animations whose `effect.target` is not in the page: `animation.finished` would never settle and `onfinish` would never run, so code waiting for them would hang. An element put back after the resume would also stay frozen.
- **Compatibility impact:** None. The add-on's code did not change.
- **Why:** Without a pause, such an animation keeps running and finishes even after its element is removed. Media differs, because the browser itself pauses a removed media element.
- **Consequence:**
  - An endless `element.animate()` animation on a removed element runs on, as it would without the add-on.
  - CSS animations and transitions need no rule: the browser cancels them when their element is removed, and the add-on lets go of them. Both behaviors were checked in Chrome 156 only.
  - A test in `test/supertimeout-extras.test.js` guards the choice.

### 2026-12-24 — “Global pause” in the names: the subscribe functions, and `isSuperTimerGlobalPauseActive()`

*(Replaces the names chosen on 2026-12-22 in “`subscribeToPauseAllSuperTimers()` replaces the name `addSuperPausable()`”. The rest of that entry stands.)*

- **Choice:**
  1. New in 2.1.0: `isSuperTimerGlobalPauseActive()` returns `true` from `pauseAllSuperTimers()` until `resumeAllSuperTimers()`, whichever connected copy was called.
  2. `subscribeToPauseAllSuperTimers()` becomes `subscribeToSuperTimerGlobalPause()`, and `unsubscribeFromPauseAllSuperTimers()` becomes `unsubscribeFromSuperTimerGlobalPause()`. The replaced names were never released, so they get no aliases. The 2.0 names, `addSuperPausable()` and `removeSuperPausable()`, stay as aliases.
  3. `pauseAllSuperTimers()`, `resumeAllSuperTimers()`, and `unpauseAllSuperTimers()` keep their names: actions say what they do, and “global pause” names the state they turn on and off.
- **Alternatives considered:**
  - No function, only a subscriber: enough to keep a button's label up to date, but a click handler then needs a variable of its own.
  - `areAllSuperTimersPaused()`: wrong, because a timer resumed with `ignoreGlobalPause` runs during the global pause, and pausing every timer one by one does not start it.
  - `isPauseAllSuperTimersActive()`, with the subscribe names unchanged: names the function instead of the state.
  - `isGlobalPauseActive()`: as a script-tag global it could clash with an app's own function, and it does not show which library it belongs to.
  - An object, `SuperTimerGlobalPause.pause()` and so on: a second way to do what the released functions do.
- **Compatibility impact:** None for released names. No newer syntax or browser feature is used, and the object that the copies share keeps its shape.
- **Why:** The owner likes the term. The API already used it in `ignoreGlobalPause` and `getPausedBy().global`, and timers and groups could say whether they are paused, but the global pause could not.
- **Consequence:** Code that tried the unreleased subscribe names must be changed.

### 2026-12-24 — `remainingTime` never exceeds `delay`, even after an early tick

*(Refines the `remainingTime` point of “`SuperInterval` keeps its own schedule, with drift correction and a `min(50 ms, delay / 2)` tolerance”, 2026-12-21.)*

- **Choice:** After a tick that ran early, the next wait is `delay` plus the time it was early, as before. `remainingTime` still reads at most `delay`, and a pause before the extra time has passed saves `delay` and drops the extra. The code already worked this way and did not change.
- **Alternatives considered:**
  - Removing the limit (proposed by Grok): a 100 ms interval would sometimes report 101 or 102, against the range `[0, delay]` promised in 2.0.0.
  - Saving the extra on a pause without showing it: keeps the range, but its timing was no better in ordinary engines, and a paused timer would show less than it saved.
- **Compatibility impact:** None. The library's code did not change.
- **Why:**
  - Early ticks are early by very little. Largest measured in 60 s, on Windows 11: Chrome 159 0.6 ms, Edge 159 0.4 ms, Firefox 162 1 ms, Node 26 1.5 ms (1.7 ms in a separate stress run).
  - With a pause in every tick in real Node, the error was about 0.5 ms per tick with and without the alternatives, because every pause also rounds the time up.
  - The limit also contains damage when the clock and the timers disagree: a pause brings a wait that grew far too long back to `delay`.
- **Consequence:**
  - Known limit: with Firefox's `privacy.resistFingerprinting` (off by default), the clock moves in 16.67 ms steps, and ticks looked up to 23 ms early. An interval that is paused in every tick then runs about 2.6 ms fast per pause (simulated).
  - The detailed README describes the limit, and a test in `test/supertimeout.test.js` guards it.

---

## Template for later entries

```
### YYYY-MM-DD — Short title

- **Choice:**
- **Alternatives considered:**
- **Compatibility impact:** (Win7 / Android 6 / none / toolchain only)
- **Why:**
- **Consequence:**
```
