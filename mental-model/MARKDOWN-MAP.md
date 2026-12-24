# Markdown map

Where to find things in this project's Markdown documents, and where new text belongs. Code, tests, and types are listed in [AGENTS.md](../AGENTS.md#project-document-index).

This file only points to other documents. It decides nothing, and when it disagrees with the document it points to, that document is right.

## Find an answer

| Question | Look in |
|---|---|
| What is this library, in one minute? | [README.md](../README.md) |
| How do I use a feature? | [Detailed README, Guide](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#guide) |
| What does a function return, and when does it throw? | [Detailed README, API reference](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#api-reference) |
| How do I pause media, animations, or a frame loop? | [Detailed README, The browser add-on](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#the-browser-add-on) |
| How exact are the timers, and what are their limits? | [Detailed README, Timing](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#timing) |
| Which browsers and Node versions work for users? | [Detailed README, Browser and Node support](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#browser-and-node-support) |
| What changed in a version? | [CHANGELOG.md](../CHANGELOG.md) |
| How do I move from 1.0 to 2.0? | [Detailed README, Upgrading from 1.0](../README_IF_YOU_NEED_ALL_THE_DETAILS.md#upgrading-from-10) |
| Which old browsers must a change keep working? | [Decisions, Compatibility policy](DESIGN_AND_DECISIONS.md#compatibility-policy) |
| Why is it done this way? | [Decisions by topic](#decisions-by-topic), below |
| What is left to do, and in what order? | [TODO.md](TODO.md), then [Suggested order of work](TODO.md#suggested-order-of-work) |
| What is left before the npm package? | [TODO, Packaging and distribution](TODO.md#3-packaging-and-distribution) |
| What was tested, on which browsers and devices? | [TODO, Tests, quality gates, and docs](TODO.md#4-tests-quality-gates-and-docs) |
| What may an AI agent do, and what needs a yes? | [AGENTS.md](../AGENTS.md) |
| What bugs did the review find? | [BUG_HUNT_FINDINGS.md](BUG_HUNT_FINDINGS.md) |
| What did a removed source comment say? | [TRIMMED.md](TRIMMED.md) |

## All documents

### In use: keep these up to date

| Document | For | What it holds |
|---|---|---|
| [README.md](../README.md) | Users | Short introduction for beginners. Links to the detailed README. |
| [README_IF_YOU_NEED_ALL_THE_DETAILS.md](../README_IF_YOU_NEED_ALL_THE_DETAILS.md) | Users | The detailed README: installation, guide, add-on, API reference, timing, limits, browser support, and upgrading. |
| [CHANGELOG.md](../CHANGELOG.md) | Users | Release history and unreleased changes. |
| [AGENTS.md](../AGENTS.md) | AI agents | Rules for working here, the public API names, and the list of code files. |
| [DESIGN_AND_DECISIONS.md](DESIGN_AND_DECISIONS.md) | Contributors | The compatibility policy and the log of confirmed decisions, oldest first. Long: search it by entry title. |
| [TODO.md](TODO.md) | Contributors | Backlog, progress, and test records. An open item is not permission to start it. |
| [MARKDOWN-MAP.md](MARKDOWN-MAP.md) | Contributors | This map. |

### Records: kept for their history

| Document | What it holds |
|---|---|
| [BUG_HUNT_FINDINGS.md](BUG_HUNT_FINDINGS.md) | Risks and bugs from the review of 2026-12-20, with measurements and the status of each. |
| [INTERVAL_TICK_FIX_PROPOSAL.md](INTERVAL_TICK_FIX_PROPOSAL.md) | The approved and applied fix for pausing inside a `SuperInterval` tick, with its measurements and conditions. Its mechanism was later replaced; the behavior was kept. |
| [TIMER_GROUPS_PLAN.md](TIMER_GROUPS_PLAN.md) | The original proposal for timer groups. Partly superseded: the decision log wins. |
| [TIMER_GROUPS_DESIGN_DISCUSSION.md](TIMER_GROUPS_DESIGN_DISCUSSION.md) | The closed discussion behind the pause model and timer groups, with the options that were turned down. |
| [TRIMMED.md](TRIMMED.md) | Comments and notes removed from the source. New removals are added, and nothing is deleted. |

## Where new text goes

| You have | Put it in |
|---|---|
| A new or changed feature | The detailed README and `CHANGELOG.md`. `README.md` only if a beginner needs it, in a line or two. |
| A choice the owner has confirmed | `DESIGN_AND_DECISIONS.md`, at the end of the log, and its title under [Decisions by topic](#decisions-by-topic) |
| A choice that is not confirmed | The chat, not a document |
| Finished or newly found work | `TODO.md` |
| A comment removed from the source | `TRIMMED.md` |
| A rule for agents | `AGENTS.md` |
| A new, renamed, or removed Markdown document | This map, in the same change. A new file needs the owner's yes first. Documents for agent work go in `mental-model/`, documents for users in the root. |

## Decisions by topic

These are the exact titles in [DESIGN_AND_DECISIONS.md](DESIGN_AND_DECISIONS.md). Search that file for a title to jump to its entry. When entries disagree, the later one wins.

### Compatibility and measuring time

- Keep backward compatibility as long as possible (2026-11-06)
- Measure elapsed time with `performance.now()` (2026-12-20)
- Verify the floor from documented feature support (2026-12-20)

### License and releases

- Adopt Community Source-Available License (2026-12-20)
- Releases: the core as 2.0.0, the add-on with the npm package as 2.1.0 (2026-12-22)
- Copies carry `LICENSE`, and the shipped files carry a copyright notice (2026-12-22)

### Timers and their API

- Accept the 2.0.0 breaking changes and timer behavior contract (2026-12-20)
- Extra callback arguments, with `this` as the timer (2026-12-20)
- Keep auto-start, add `createStopped()` and `start()` (2026-12-20)

### How intervals keep time

- `SuperInterval` keeps its own schedule, with drift correction and a `min(50 ms, delay / 2)` tolerance (2026-12-21)
- A late `SuperInterval` tick always makes up for its lateness, within the tolerance (2026-12-22)
- `remainingTime` never exceeds `delay`, even after an early tick (2026-12-24)

### Pausing, groups, and pausables

- Pause only our own timers; freezing more comes through DOM-free pausables, then an optional add-on (2026-12-20)
- Pause model: independent holds, with an explicit global-pause exception (2026-12-20)
- `pausedBy`: a frozen snapshot that names groups, with `group.has()` (2026-12-20)
- Timer groups: membership and lifecycle rules (2026-12-20)
- Timer groups: return values, group API, pausables, and errors (2026-12-20)
- Timer groups: `has()` means active membership; three new globals (2026-12-20)
- Timer groups and pausables: the last open details (2026-12-21)
- `group.clearTimers()`: keep links by default, `{ unlink: true }` to drop them; groups also remember idle members (2026-12-21)
- `subscribeToPauseAllSuperTimers()` replaces the name `addSuperPausable()` (2026-12-22)
- “Global pause” in the names: the subscribe functions, and `isSuperTimerGlobalPauseActive()` (2026-12-24)

### Browser add-on: media and animations

- The add-on comes before packaging; it scans what it can find, wraps what it is handed, and never replaces browser built-ins (2026-12-21)
- Add-on: resume only what it paused, and let go of anything touched (2026-12-21)
- Add-on: when the browser refuses to resume (2026-12-21)
- Add-on: CSS animations are paused with the Animation API (2026-12-21)
- Add-on names: `supertimeout-extras.js`, one `SuperTimeoutExtras` global (2026-12-22)
- Add-on testing: fakes in Node, current browsers, and the owner's Windows 7 PC and old Android phone (2026-12-22)
- Add-on: seven rules settled by measuring real browsers (2026-12-22)
- Add-on: animations of removed elements are still resumed (2026-12-24)
- Howler gets its own add-on in 2.2.0; until then, a README recipe (2026-12-22)

### Browser add-on: `FrameLoop`

- `FrameLoop` is a real super timer, through an internal core hook (2026-12-22)
- `FrameLoop`: start state (2026-12-22)
- `FrameLoop`: the callback, `frame.delta`, `frame.runTime`, and `maxDelta` (2026-12-22)
- `FrameLoop`: errors and control from inside the callback (2026-12-22)
- `FrameLoop` supports dedicated Web Workers in 2.1.0 (2026-12-22)
- `FrameLoop` is experimental in 2.1.0 (2026-12-22)
- `FrameLoop` makes one trial frame request before the first loop (2026-12-22)
- `FrameLoop` corrects frame times that are on another clock (2026-12-22)

### Loading, copies, and the npm package

- When the script loads twice, the first copy wins (2026-12-20)
- The npm package is named `supertimeout-js` (2026-12-22)
- The package ships the script-tag file and ESM, not CommonJS (2026-12-22)
- Copies share the global pause, not the library (2026-12-22)
- The ESM files are generated from the script-tag files (2026-12-23)

### TypeScript types

- TypeScript types: a hand-written `supertimeout.d.ts`, strict, for TypeScript 4.9 and newer (2026-12-21)
- Types: keep class declarations; the type checks live in `types/check.ts` (2026-12-21)

### Tests on GitHub

- Run the tests in GitHub Actions on Node 22, 24, and 26 (2026-12-20)
- Find test files with a quoted glob (2026-12-20)

### Documents and demo pages

- README as a product page: one file, and what it promises about browsers, Node, and the license (2026-12-21)
- A short README for beginners in front of the detailed one (2026-12-22)
- The two demo pages stay as legacy pages (2026-12-22)
- Documents for agent work live in `mental-model/` (2026-12-23)

### Logo

- The logo: a paused stopwatch, with separate drawings for small sizes (2026-12-23)
