# Timer groups design — discussion brief

**Status:** Discussion closed. It started 2026-12-20, and every question below is now decided. Question 1 (the pause model, its details, and `pausedBy`) is **decided**: see below and `DESIGN_AND_DECISIONS.md`. Question 2 is decided too. All design questions are settled. The 2.0.0 part (the timer's own hold, the global hold, the lasting global pause, `ignoreGlobalPause`, and `getPausedBy()` with an empty `groups` list) was built on 2026-12-20. Groups and pausables were built on 2026-12-21, after the last open details were logged in `DESIGN_AND_DECISIONS.md` (“Timer groups and pausables: the last open details”).

This file is for handing the timer-groups design discussion to another agent or person. It is self-contained. Read it together with the files listed under [Sources](#sources).

---

## Rules for whoever picks this up

- **Discuss only.** Do not write library code, tests, or log entries from this file. `TIMER_GROUPS_PLAN.md` says the same: “This plan does not authorize implementation.”
- **Decisions belong to TopraksoyEarthmanTsuchimoto.** Propose options with gains, losses, and a recommendation. Add an entry to `DESIGN_AND_DECISIONS.md` only after they confirm in chat.
- **Do not re-open logged decisions** (listed under [Constraints](#constraints-already-decided)) unless they ask to.
- **Explain tooling in plain language.** They are a frontend developer; do not assume Node, npm, or CI knowledge.
- Never commit, push, or open a pull request unless they ask.

---

## Background

SuperTimeout-JS is a small JavaScript library (`supertimeout.js`) with pausable versions of `setTimeout` and `setInterval`. Version 2.0.0 is in development and **not released yet**. *(Released on 2026-12-22.)* It is loaded with a `<script>` tag and puts its names on `globalThis`. ESM / npm packaging is planned but not decided.

### Current public API (2.0.0-dev)

- `new SuperTimeout(callback, delay, ...args)` and `new SuperInterval(callback, delay, ...args)` start at once. Extra arguments go to the callback, and `this` inside the callback is the timer.
- `SuperTimeout.createStopped(...)` and `SuperInterval.createStopped(...)` take the same arguments but return a timer in the `"idle"` status that waits for `start()`.
- Instance methods: `start()`, `pause()`, `resume(options?)`, `clear()`, `restart()`, `getPausedBy()`. `start()`, `pause()`, and `resume()` return `true` if the call changed the timer's pause controls (or started it) and `false` if it changed nothing. `start()` warns once per timer (`console.warn`) when the call is probably a mistake.
- Pausing uses independent holds (built 2026-12-20): a timer's own `pause()` and the global pause are separate, the global pause lasts until `resumeAllSuperTimers()`, and `resume({ ignoreGlobalPause: true })` runs a timer through the current global pause.
- Read-only getters: `remainingTime`, `status` (`"idle" | "running" | "paused" | "cleared" | "completed"`), `delay`, `isPaused`.
- Globals: `pauseAllSuperTimers()`, `resumeAllSuperTimers()` (alias `unpauseAllSuperTimers()`), `getActiveSuperTimerCount()`. Active timers (running or paused) live in a private `Set`.

### Pause behavior before 2026-12-20: “last call wins”

This section describes the code before the hold model was built; it is kept because the options below compare against it. Any pause paused and any resume resumed, no matter who made the call:

```js
pauseAllSuperTimers();
timer.resume();           // runs again, although the global pause is still on

widgetTimer.pause();      // a widget paused its own timer
resumeAllSuperTimers();   // runs again, although the widget wanted it paused
```

---

## Constraints already decided

All of these are logged in `DESIGN_AND_DECISIONS.md`.

- **Browser floor:** Windows 7 and Android 6.0, meaning Chrome 96 / Samsung Internet 17, Chrome 106 / Edge 109, and Firefox 115. Internet Explorer is out of scope. Anything newer needs a compatibility briefing first. `#` private fields and methods, `WeakRef` (Chrome 84 / Firefox 79), and `AggregateError` (Chrome 85 / Firefox 79) are within the floor.
- **The core library stays DOM-free and runs in Node.** It must not use `window`, `document`, or other DOM APIs.
- **No trailing options object in the constructor.** Extra constructor arguments go to the callback, so the plan's `new SuperTimeout(fn, 5000, { group })` would pass `{ group }` to the callback. One way around it: `createStopped()`, then add the timer to the group, then `start()`. *(Later decided: `group.add()` works on running timers too, so `createStopped()` is optional; see Question 2, item 1.)*
- **Pausables are part of the groups design.** Any object with `pause()` and `resume()` (a game loop, and later media or CSS animations through an optional DOM add-on) can join the global pause and groups. The core tracks pause sources for them with the same rule as for timers: it calls `pause()` when the first source pauses the object and `resume()` when the last one lets go. Settle one pause model for timers and pausables, then build pausables and groups together. The DOM add-on comes after packaging, as a separate optional file. *(Order reversed on 2026-12-21: the add-on comes before packaging.)*
- **Additive changes are preferred.** Renames keep the old names as aliases.
- **Globals:** do not change how globals are exposed until packaging is approved. Adding `SuperTimerGroup` and a global-pausables function needs an explicit yes. *(Given 2026-12-20 for `SuperTimerGroup`, `addSuperPausable`, and `removeSuperPausable`; see Question 2, item 11.)*

---

## Question 1 (decided 2026-12-20): the pause model

**Decision:** option A, independent holds, plus one explicit exception:

```js
timer.resume({ ignoreGlobalPause: true });
```

This releases the timer's own hold and lets it run through the current global pause. Any group pause still holds it, and when the global pause ends, the exception ends too. A plain `resume()` stays predictable; the exception is a deliberate escape hatch, at the cost of one extra rule to document. Logged in `DESIGN_AND_DECISIONS.md`, “Pause model: independent holds, with an explicit global-pause exception.” The follow-up details are in [Question 1b](#question-1b-details-of-the-decided-model).

The analysis that led to the decision follows, kept for reference.

When several sources pause the same timer or pausable, who may resume it?

**Pause sources:** a direct `.pause()` call on the timer, the global pause (`pauseAllSuperTimers()`), and each group the item belongs to.

`TIMER_GROUPS_PLAN.md` already requires: “Resuming a group must not restart its timers while a global pause is still active.” “Last call wins” cannot meet that.

### Options

**A. Independent holds everywhere.** Each source holds its own pause, and the item runs only when no source holds it. `resume()`, `resumeAllSuperTimers()`, and `group.resume()` each release only their own hold.

**B. Holds for the global pause and groups; a direct `timer.resume()` overrides all.** The global pause and groups are holds, and `timer.pause()` adds one too. But `timer.resume()` clears every hold, as a manual override.

**C. Last call wins (the behavior before the hold model).** Groups just call `pause()` / `resume()` on their members.

| | A | B | C |
|---|---|---|---|
| Group resume during a global pause | Stays paused ✓ | Stays paused ✓ | Restarts ✗ |
| A widget's own `.pause()`, then resume-all | Stays paused ✓ | Stays paused ✓ | Restarts ✗ |
| Global pause, then `timer.resume()` | Stays paused (the global hold remains) | Runs (override) | Runs |
| One rule for timers, groups, global, and pausables | Yes | One exception | Yes, but groups break the plan's rule |
| Existing behavior that changes | Both examples above | Only the widget example | None |
| Existing tests that change | One: “pausing an already-paused timer is harmless for timeouts and intervals” (both its timeout and its interval half call `.resume()` after `pauseAllSuperTimers()`) | None | None |

A correction to the earlier chat: it said option A changes “two existing tests.” It is one test, with two halves. *(Corrected again when option A was built: three tests changed, as recorded in the pause-model entry of `DESIGN_AND_DECISIONS.md`. Besides the one above, the pause-all / alias test lost its snapshot-safety check, and the DOM-globals scan had to skip the snapshot key `self:`.)*

### Why decide before 2.0.0 ships, even if groups come later

Options A and B change what `resumeAllSuperTimers()` (and, for A, `.resume()`) do. If 2.0.0 ships with “last call wins” and a later release switches to holds, that is another breaking change, a 3.0.0. 2.0.0 is already a major, unreleased version, so it is the cheapest moment to adopt the rule. The hold rule can ship in 2.0.0 even if groups ship later. The `CHANGELOG.md` “Breaking Changes” and the README “Upgrading from 1.0” table would then gain a line; 1.0 also behaved as “last call wins.”

### Recommendation that was made: A

It is one rule for everything. It also fixes a problem that exists today without groups: a widget's own pause is undone by the next resume-all. Its cost is that `timer.resume()` can no longer cancel a global pause; the user then added the `ignoreGlobalPause` exception for that. A read-only getter such as `pausedBy` (which sources hold the timer) would let callers see why a timer is still paused.

---

## Question 1b: details of the decided model

All items are decided; item 8 (`pausedBy`) is detailed in Question 1c.

1. **Is the global pause a state or a one-time action?** — **Decided 2026-12-20: it lasts until it ends.** `pauseAllSuperTimers()` starts a global pause that lasts until `resumeAllSuperTimers()`. A timer created, started, or restarted during it starts paused. Logged in the pause-model entry of `DESIGN_AND_DECISIONS.md`. The reasoning, for reference: today `pauseAllSuperTimers()` pauses the timers that exist at that moment. A timer created afterwards runs. Under holds, and with the exception ending “when the global pause ends,” the global pause looks like a **state** that lasts until `resumeAllSuperTimers()`. If it is a state, a timer created or restarted during a global pause starts paused. That matches the groups plan's rule for groups, but it is a further behavior change. For example, a page that pauses everything and then creates a fresh timer for a “Resume in 3…” countdown would find that timer held. Calling `resume({ ignoreGlobalPause: true })` on that timer would be the way out.
2. **Repeated `pauseAllSuperTimers()`.** — **Decided:** while the global pause is already on, another call does nothing, and existing exceptions stay.
3. **How long the exception lasts.** — **Decided:** until the current global pause ends, whatever the timer does in between. If the timer is then paused and plainly resumed during the same global pause, it runs again. `restart()` keeps the exception too.
4. **When there is no global pause.** — **Decided:** `resume({ ignoreGlobalPause: true })` acts like a plain `resume()`, and nothing carries over to a later global pause.
5. **Timer has no own hold, only the global one.** — **Decided:** `resume({ ignoreGlobalPause: true })` still exempts it and returns `true`.
6. **Bad options.** — **Decided:** unknown keys and non-boolean values throw an error, so a misspelled escape hatch does not fail silently.
7. **Groups and pausables.** — **Decided:** no `ignoreGlobalPause` for `group.resume()` or for pausables in the first version; add later if needed.
8. **Seeing why a timer is paused (`pausedBy`).** — **Decided:** see [Question 1c](#question-1c-pausedby).
9. **When to build the hold model.** — **Decided:** the timer's own hold, the global hold, and the exception go into 2.0.0 before release, and groups and pausables come later on top. *(The 2.0.0 part was built on 2026-12-20. Groups and pausables were built on 2026-12-21.)*

All decided items are logged in the pause-model entry of `DESIGN_AND_DECISIONS.md`.

---

## Question 1c: `pausedBy`

**Direction from the user (2026-12-20):** a read-only snapshot that describes every pause source the same way once groups arrive, for example an object with `self` and `global` booleans plus a `groups` list. Neither the snapshot nor the list may let callers change the timer's state. **Decided 2026-12-20: option D, names plus `group.has(timer)`.** Logged in `DESIGN_AND_DECISIONS.md`, “`pausedBy`: a frozen snapshot that names groups, with `group.has()`.” **Form decided 2026-12-20: a method, `timer.getPausedBy()`.** The examples below use the earlier `pausedBy` spelling.

Shape:

```js
timer.pausedBy;  // { self: false, global: true, groups: [] }   (frozen object, frozen list)
```

- Each read returns a new frozen snapshot (`Object.freeze` on the object and the list, within the floor). Changing it is impossible, and changing an old copy could not affect the timer anyway.
- It describes what holds the timer **right now**. A running timer reports `false`, `false`, `[]`. This includes a timer exempted with `ignoreGlobalPause`, which is not held by the global pause. Idle, completed, and cleared timers report the same, because nothing holds them.
- `groups` exists from 2.0.0 as an empty list, so the shape does not change when groups arrive.
- A side effect of a getter that returns a new object: `timer.pausedBy === timer.pausedBy` is `false`. A method such as `getPausedBy()` would make that more obvious; the user suggested a snapshot, and either form fits.

**What the `groups` list contains (decided: D).**

| | Identifies the group? | Can a caller change timer state with it? | Useful for |
|---|---|---|---|
| A. The group objects themselves | Yes, exactly (`pausedBy.groups.includes(lessonGroup)`) | **Yes, indirectly:** anyone holding the timer could call `.resume()` on a group they never owned | Code that owns the groups |
| B. Group names, from an optional name given at creation (`new SuperTimerGroup("lesson")`) | By name only; unnamed groups show as `null`, and names can repeat | No | Logs, debugging, people reading output |
| C. A count only (`groups: 2`) | No | No | Little more than a yes/no |
| D. B plus `group.has(timer)` on the group | Names for reading; exact identity for whoever holds the group object, by asking the group instead of the timer | No: only a caller that already has the group can act on it | Both |

**Why D.** It meets the “cannot alter state” rule: the snapshot hands out no objects with methods. Code that owns a group can still check exactly, with `lessonGroup.isPaused && lessonGroup.has(timer)`. Cost: groups gain an optional name and a `has()` method, both small and additive.


---

## Question 2: smaller decisions (proposed defaults)

These defaults assume option A, which is now decided. Items 1–5, 9, and 12 are logged in `DESIGN_AND_DECISIONS.md`, “Timer groups: membership and lifecycle rules.” Items 6, 7, 8, and 10, the `start()` return value, and `getPausedBy()` are logged in “Timer groups: return values, group API, pausables, and errors.” `has()` (item 7) and the new globals (item 11) are logged in “Timer groups: `has()` means active membership; three new globals.”

1. **Joining a group.** — **Decided 2026-12-20.** `group.add(item)` and `group.remove(item)`, for timers and pausables alike. Adding a running timer to a paused group pauses it at once. Because of that, `createStopped()` is optional for groups, not required: a timer that ran for a moment before joining has used only that moment.
2. **How many groups per item.** — **Decided 2026-12-20.** Several. Under A each group is only one more hold, so this costs almost nothing, and the plan's “at most one group” limit is unnecessary.
3. **Membership and memory.** — **Decided 2026-12-20.**
   - A group tracks only its active members.
   - A completed or cleared timer leaves the group's active set but remembers its groups, and rejoins them on `restart()`. That meets the plan's rule that a timer restarted while its group is paused starts paused.
   - Groups then never hold finished timers, so a group used for many short timers does not grow forever.
   - Pausables stay members until removed.
4. **Idle timers.** — **Decided 2026-12-20.** A `createStopped()` timer added to a paused group stays `"idle"`. When `start()` runs while a hold exists, it becomes `"paused"` with its full delay left. `start()` then returns `true`, because the timer left `"idle"` (decided).
5. **What a held timer looks like.** — **Decided 2026-12-20.** `status` is `"paused"`, `isPaused` is `true`, and `remainingTime` stays fixed, whichever source holds it.
6. **Return values.** — **Decided 2026-12-20 (wording revised).** `true` means the call changed the timer's pause controls: normally by adding or releasing this source's hold, and with `resume({ ignoreGlobalPause: true })` also by creating the current-pause exception. `false` means nothing changed. A `true` does not promise the timer is running; `status` and `getPausedBy()` show that.
7. **Group API surface.** — **Decided 2026-12-20.** `new SuperTimerGroup(name?)`, `add`, `remove`, `has`, `pause`, `resume`, `isPaused`, and a `size` getter counting currently active members (timers and pausables). `add()` / `remove()` return `true` when membership changed; adding an existing member does nothing. `add()` throws unless the item is a SuperTimeout, a SuperInterval, or an object with callable `pause()` and `resume()`, and it rejects groups explicitly (no accidental nesting). `group.clearTimers()` is the reserved name for cancelling the group's timers; the feature is deferred, and its membership rule (do cleared timers keep their group link for `restart()`?) is settled when it is built. *(`clearTimers()` was settled and built on 2026-12-21: cleared timers keep their link by default, and `clearTimers({ unlink: true })` removes it.)*
   - **`has()` means currently active membership** (decided), the same members `size` counts. A completed or cleared timer gives `false` until `restart()` rejoins it. `remove()` still works on such a timer, forgetting the link so `restart()` won't rejoin, and returns `true`; the docs must say that `has()` can be `false` while `remove()` returns `true`.
8. **Pausables and the global pause.** — **Decided 2026-12-20.** `addSuperPausable(obj)` / `removeSuperPausable(obj)` (if the globals are approved, item 11), plus `group.add()` for groups. A pausable added during a global pause is registered and paused at once; adding it again does nothing. Pausables do not count in `getActiveSuperTimerCount()`.
9. **Pausable contract.** — **Decided 2026-12-20.** The library calls the object's `pause()` only when its first hold appears, and `resume()` only when its last hold goes. The object never sees nested calls.
10. **Errors.** — **Decided 2026-12-20.** The library updates its own records before calling user `pause()` / `resume()`, then carries on with the rest. One thrower: its original error is rethrown. Several: one `AggregateError`. The docs must say that the thrower's own state may be unknown, and that a failed `add()` can throw while leaving the item registered.
11. **New globals.** — **Decided 2026-12-20 (approved by the user).** `SuperTimerGroup`, `addSuperPausable`, and `removeSuperPausable`. The script-tag file puts them on `globalThis`; the later ESM build exports them without writing to `globalThis`.
11b. **Snapshot-safety test (for the build).** Pause-all and resume-all loop over a copy of the active set. Until pausables exist, no user code runs inside those loops, so the old test that proved the copy matters was retired when the hold model was built. When pausables are built, add a test where a pausable's `pause()` / `resume()` creates, clears, or adds items during the loop.
12. **Loading the script twice.** — **Decided 2026-12-20.** The first loaded copy wins (logged decision), so groups and pausables live in the first copy's registry. Nothing new is needed for the script-tag file. The ESM and script-tag combination belongs to packaging.

---

## Already ruled out

- **The `{ group }` constructor option:** it conflicts with extra callback arguments.
- **A freeze helper inside the core:** the core must stay DOM-free.
- **Building pausables before this design:** they must share the same pause model.

---

## Sources

- `TIMER_GROUPS_PLAN.md` — the original proposal, now with a “Pausables” section and the constructor-conflict note.
- `DESIGN_AND_DECISIONS.md` — the compatibility floor, and the 2026-12-20 entries “Extra callback arguments, with `this` as the timer,” “Keep auto-start, add `createStopped()` and `start()`,” “Pause only our own timers; freezing more comes through DOM-free pausables, then an optional add-on,” and “Pause model: independent holds, with an explicit global-pause exception.”
- `AGENTS.md` — rules for agents working in this repository.
- `supertimeout.js` — current source, with the independent holds (the timer's own hold, the global hold, and the `ignoreGlobalPause` exception) and `getPausedBy()`, and since 2026-12-21 groups and pausables.
- `test/supertimeout.test.js` — current tests (75 as of 2026-12-21, after groups and pausables were built, all passing on Node 22, 24, and 26).
