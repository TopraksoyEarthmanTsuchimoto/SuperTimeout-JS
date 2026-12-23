# AGENTS.md

Instructions for AI agents working in SuperTimeout-JS. Read this file first, then `DESIGN_AND_DECISIONS.md`, then `TODO.md`, then `supertimeout.js`. Do not assume backend, npm, or CI knowledge; explain those in plain language.

Goal: raise this library to **commercial quality** (correct timers, versionable API, tests, shippable package) **without** silently breaking the compatibility floors.

---

## Do not start work from the backlog

`TODO.md` is a backlog, not a mandate.

- Do **not** start any TODO item until TopraksoyEarthmanTsuchimoto says to do that item (or names it clearly) in the current chat.
- Do **not** skip ahead to neighboring items. Completing one item is not permission for the next.
- Suggested order in `TODO.md` is advice for TopraksoyEarthmanTsuchimoto, not a queue you drain on your own.
- When approved work is actually done, **tick the matching checkboxes in `TODO.md` in the same change.**

---

## Files you may touch

- Edit **only files TopraksoyEarthmanTsuchimoto named** or files that **already exist**, unless this document already authorizes a specific new file.
- **New files need a separate yes** in chat, except:
  - `TRIMMED.md` — approved archive for text removed from shipped source. Create it on the first trim if it is missing.
  - This `AGENTS.md` — already requested.
- `LICENSE`, `CHANGELOG.md`, `supertimeout.d.ts`, `test/supertimeout.test.js`, `types/check.ts`, `package.json`, and `.github/workflows/test.yml` already exist; edit them as needed when approved work touches them.
- Do not add `dist/`, more CI workflows, or other scaffolding until TopraksoyEarthmanTsuchimoto explicitly allows those files.

---

## The two README files

- **Keep `README.md` short.** It introduces the library to teenagers and to beginner and intermediate developers. Do not add details, edge cases, or reference material to it.
- **Put details in `README_IF_YOU_NEED_ALL_THE_DETAILS.md`:** the full guide, the API reference, timing rules, limits, browser support, and upgrade notes.
- When a feature is added or changed, document it in the detailed file. Change `README.md` only if a beginner needs to know it, and then in a line or two.
- `README.md` always keeps two facts, that `supertimeout.js` pauses only super timers and that the license is source-available, not open source, and its link to the detailed file.

---

## Git

Never commit, push, or open a pull request unless TopraksoyEarthmanTsuchimoto explicitly asks in that chat.

---

## Compatibility (must follow)

Source of truth: `DESIGN_AND_DECISIONS.md`.

- Prefer backward compatibility as long as possible.
- Floors: **Windows 7** (latest updates available for it) and **Android 6.0**.
- **Internet Explorer is out of scope** (all versions, including IE11). Do not support, polyfill, test, or treat “breaks IE” as a loss.
- In-scope engines (conservative): **Samsung Internet 17 ≈ Chrome 96**, **Chrome 106 / Edge 109**, **Firefox 115**.
- If a change would fail those in-scope browsers, **stop and advise** (what breaks, gains, losses, ways to keep both, reversibility, recommendation). Do not implement the break until TopraksoyEarthmanTsuchimoto decides. Record the choice in `DESIGN_AND_DECISIONS.md` **only after** confirmation in chat.
- Breaking IE does **not** require that briefing.

Shipped library vs toolchain: requiring modern Node to *build* is a smaller issue than requiring a modern browser to *run* `supertimeout.js`. Still state both.

---

## Decisions

- `DESIGN_AND_DECISIONS.md` is the log of **confirmed** choices.
- **Never invent a decision** because an implementation default was convenient.
- Propose in chat. Write the log entry **only after TopraksoyEarthmanTsuchimoto confirms**.
- Do not re-litigate logged decisions unless TopraksoyEarthmanTsuchimoto reopens them.

---

## Public API

Current names (released in 2.0.0 unless marked otherwise, see `CHANGELOG.md`):

- Globals: `SuperTimeout`, `SuperInterval`, `pauseAllSuperTimers`, `resumeAllSuperTimers`, `unpauseAllSuperTimers` (alias of `resumeAllSuperTimers`), `getActiveSuperTimerCount`, `SuperTimerGroup`, `subscribeToPauseAllSuperTimers` and `unsubscribeFromPauseAllSuperTimers` (new in 2.1.0, not released yet), and their aliases from 2.0, `addSuperPausable` and `removeSuperPausable`.
- Constructors: `new SuperTimeout(callback, delay, ...args)` and `new SuperInterval(callback, delay, ...args)`. Extra arguments go to the callback, and `this` inside it is the timer.
- Static factories: `SuperTimeout.createStopped(callback, delay, ...args)` and `SuperInterval.createStopped(...)` create an `"idle"` timer that waits for `start()`.
- Instance methods: `start`, `pause`, `resume(options?)`, `clear`, `restart`, `getPausedBy`. `start`, `pause`, and `resume` return `true` if the call changed the timer's pause controls (or started it), `false` otherwise. `resume({ ignoreGlobalPause: true })` runs a timer through the current global pause. `getPausedBy()` returns a frozen `{ self, global, groups }` snapshot; `groups` lists the names of the groups holding the timer.
- Groups: `new SuperTimerGroup(name?)` with `add`, `remove`, `has`, `pause`, `resume`, `clearTimers(options?)`, and read-only `name`, `isPaused`, `size`. Pausables (objects with `pause()` / `resume()`) join the global pause with `subscribeToPauseAllSuperTimers` / `unsubscribeFromPauseAllSuperTimers` and groups with `group.add` (see `DESIGN_AND_DECISIONS.md`, the “Timer groups” entries).
- Pausing uses independent holds: a timer's own `pause()` and the global pause are separate, and the global pause lasts until `resumeAllSuperTimers()` (see `DESIGN_AND_DECISIONS.md`, “Pause model”).
- Instance read-only getters: `remainingTime`, `status`, `delay`, `isPaused`.
- Types: `supertimeout.d.ts` describes all of the above for TypeScript 4.9 and newer (see `DESIGN_AND_DECISIONS.md`, “TypeScript types”).

The hidden load marker (`globalThis[Symbol.for("SuperTimeout-JS")]`) also carries `internals`, a hook for `supertimeout-extras.js` only. It is not a public API: leave it out of the README's API reference and the types, and raise its `revision` whenever the hook changes in a way the add-on must know about.

A second hidden property, `globalThis[Symbol.for("SuperTimeout-JS shared pause")]`, lets separate copies share the global pause (see `DESIGN_AND_DECISIONS.md`, “Copies share the global pause, not the library”). Once 2.1.0 is released, its shape, and the four functions that each copy adds to it, must stay the same in every 2.x version.

The 1.0 global list `listOfAllTickingSuperTimers` was removed by the confirmed 2.0 break (see `DESIGN_AND_DECISIONS.md`, 2026-12-20). Do not bring it back without a decision.

- **Additive changes are preferred.**
- **Renames are allowed if old names keep working as aliases** (e.g. `resumeAllSuperTimers` plus `unpauseAllSuperTimers`). Do not drop an old name without an explicit break decision.

---

## How to change `supertimeout.js`

When TopraksoyEarthmanTsuchimoto has approved work on the shipped file:

- Move toward a **short commercial source**: explicit status, private state when the floor allows (or equivalent that still runs on Chrome 96 / Firefox 115), **minimal comments**, **no essay comments**.
- **Never treat trimmed text as disposable.** Move removed comments, earlier statements, and narrative into **`TRIMMED.md`** (dated sections, enough context to restore). If a trim would lose information and you cannot archive it, stop.
- Do not use `window`, `document`, or other DOM APIs in the library. It must run in **browsers and Node** even before an official package.
- Do **not** change how globals are exposed until packaging is approved. The one approved exception is the load guard: a second copy keeps the first copy's globals (see `DESIGN_AND_DECISIONS.md`, “When the script loads twice, the first copy wins”). Keep it, and keep the `VERSION` constant in step with the header comment.
- Keep `supertimeout.d.ts` in step with the API, and its version line with `VERSION`. Every API change updates it and `types/check.ts`, and the check must pass on TypeScript 4.9 and the current release (commands at the top of the check file). TypeScript runs only through `npx`; do not add it to the repository (as a dependency in `package.json`, `node_modules`, `tsconfig.json`) without a go-ahead.
- Never edit `supertimeout.mjs`, `supertimeout-extras.mjs`, or their `.d.mts` files. They are generated: after every change to a source or `.d.ts` file, run `node build-esm.mjs` (a test fails if they are out of date). Keep the `// build-esm:` marker comments in the sources; they show the script which sections differ in the ESM files.
- The same goes for the add-on: keep `supertimeout-extras.d.ts` and `types/check-extras.ts` in step with `supertimeout-extras.js`, and its `VERSION`, header comment, and types' version line with the core's. `package.json` has the same version.

Private `#` fields (Chrome 74+ / Firefox 90+) and `#` methods (Chrome 84+ / Firefox 90+) are within the floor. The shipped source already uses `#` fields plus module-private symbols (confirmed in the 2.0 decision). Adopting other newer syntax still needs a compatibility check first.

---

## Node, npm, CI, packaging (advise-and-wait)

TopraksoyEarthmanTsuchimoto is a frontend developer. On Node, npm, ESM vs CJS, CI, publishing, and similar tooling:

- **Advise and wait.** Explain what it is, gains, losses, recommendation. Do not implement until a go-ahead.
- This library does **not** need a server. Node support means the same timer logic plus, later, `import`/`require` and tests with fake timers.

**Packaging plan (the ESM files and `package.json` were built on 2026-12-23; each further step needs its own go-ahead).** `package.json` keeps `"private": true` until the owner decides to publish.

| Build | Role |
|---|---|
| Classic / IIFE (CDN, `<script>`) | Assign every global listed under “Public API” (timers, `SuperTimerGroup`, pause/resume-all, the pausable functions, **all aliases**, and `getActiveSuperTimerCount`) on **`globalThis`** (not `window` / `global` detect). The add-on's file assigns only `SuperTimeoutExtras`. |
| ESM (no CJS, decided 2026-12-22) | Named `export` only. **Do not** write to `globalThis`, except the hidden shared-pause property. |

The license is decided: the Community Source-Available License in `LICENSE` (see `DESIGN_AND_DECISIONS.md`, 2026-12-20). Do not change it or publish anything without a go-ahead.

---

## Compatibility-break briefing (template)

When required, provide:

1. What would break (floor, browser+version, feature)
2. What we gain
3. What we lose (library vs toolchain)
4. Ways to keep both
5. Reversibility
6. Recommendation

Do not present one path as inevitable.

---

## Session start

1. Read `AGENTS.md`, [`DESIGN_AND_DECISIONS.md`](DESIGN_AND_DECISIONS.md), and [`TODO.md`](TODO.md).
2. Inspect [`supertimeout.js`](supertimeout.js) and [`TRIMMED.md`](TRIMMED.md) if present.
3. Read the other project documents in the index below when they affect the task; proposed plans, discovery notes, and bug-hunt notes are context, not authorization to implement backlog work.
4. Wait for TopraksoyEarthmanTsuchimoto to name the work. If asked “what’s next,” point at [`TODO.md`](TODO.md) suggested order and wait.
5. After approved work: tick `TODO.md`; add a design-log entry only if a choice was confirmed in that chat.

Until TopraksoyEarthmanTsuchimoto says otherwise, **do not describe this library as production-ready.**

## Project document index

Use this index so project guidance, decisions, plans, review notes, and supporting materials are easy to find. Read the relevant items for the task; a plan or review note does not itself authorize implementation.

### Guidance and product documentation

- [AGENTS.md](AGENTS.md) — contributor instructions and compatibility rules (this file).
- [README.md](README.md) — short introduction for beginners; keep it brief and link to the detailed README.
- [README_IF_YOU_NEED_ALL_THE_DETAILS.md](README_IF_YOU_NEED_ALL_THE_DETAILS.md) — the detailed README: user-facing usage, installation, API reference, and behavior notes.
- [DESIGN_AND_DECISIONS.md](DESIGN_AND_DECISIONS.md) — confirmed compatibility and design decisions.
- [TODO.md](TODO.md) — backlog and suggested order; not a mandate.
- [CHANGELOG.md](CHANGELOG.md) — release history and unreleased changes.
- [LICENSE](LICENSE) — usage and redistribution terms.
- [TRIMMED.md](TRIMMED.md) — archived source comments and narrative.

### Plans and review records

- [TIMER_GROUPS_PLAN.md](TIMER_GROUPS_PLAN.md) — original timer-groups proposal and implementation plan, partly superseded by the logged groups decisions; not approval to implement.
- [TIMER_GROUPS_DESIGN_DISCUSSION.md](TIMER_GROUPS_DESIGN_DISCUSSION.md) — self-contained record of the closed timer-groups design discussion (pause model, options, the decisions made); discussion only.
- [INTERVAL_TICK_FIX_PROPOSAL.md](INTERVAL_TICK_FIX_PROPOSAL.md) — the approved and applied fix for pausing inside a `SuperInterval` tick, with its measurements and the conditions it was approved under.
- [BUG_HUNT_FINDINGS.md](BUG_HUNT_FINDINGS.md) — review risks and findings, with their measurements and status.

### Source, tests, and examples

- [supertimeout.js](supertimeout.js) — shipped library source.
- [supertimeout-extras.js](supertimeout-extras.js) — optional browser add-on, in development for 2.1.0. Its `VERSION` stays the same as the core's.
- [supertimeout.d.ts](supertimeout.d.ts) — TypeScript types for the script-tag globals.
- [supertimeout-extras.d.ts](supertimeout-extras.d.ts) — TypeScript types for the add-on.
- [build-esm.mjs](build-esm.mjs) — writes the four ESM files below from the script-tag files and their types.
- [supertimeout.mjs](supertimeout.mjs), [supertimeout-extras.mjs](supertimeout-extras.mjs), [supertimeout.d.mts](supertimeout.d.mts), [supertimeout-extras.d.mts](supertimeout-extras.d.mts) — generated ESM files and types; do not edit.
- [package.json](package.json) — npm package description; private, nothing is published yet.
- [test/package.test.js](test/package.test.js) — checks the generated files, the generator, `package.json`, and how the ESM files load, and runs the other tests on the ESM code.
- [test/supertimeout.test.js](test/supertimeout.test.js) — automated timer tests.
- [test/supertimeout-extras.test.js](test/supertimeout-extras.test.js) — automated add-on tests, with stand-ins for browser objects.
- [types/check.ts](types/check.ts) — compile-time checks for `supertimeout.d.ts`; run with the TypeScript compiler (commands at its top). It is outside `test/` so that `node --test` does not run it.
- [types/check-extras.ts](types/check-extras.ts) — the same for `supertimeout-extras.d.ts`.
- [.github/workflows/test.yml](.github/workflows/test.yml) — runs the tests on GitHub (Node 22, 24, 26) for every push and pull request.
- [supertimeout_example.html](supertimeout_example.html) — timeout demo; a legacy page that other sites link to, so do not move, rename, or redesign it.
- [superinterval_example.html](superinterval_example.html) — interval demo; a legacy page, like the timeout demo.
- [archive/older_version.html](archive/older_version.html) — historical prototype; not the current API.
