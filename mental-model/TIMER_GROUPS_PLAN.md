# Timer Groups Plan

**Status:** Original proposal, partly superseded. The design was settled on 2026-12-20 in `DESIGN_AND_DECISIONS.md` (“Pause model”, “`pausedBy`”, and the three “Timer groups” entries), and those entries win wherever this plan differs. The timer's own hold and the global hold are built. Groups and pausables were built on 2026-12-21, after the last open details were logged (“Timer groups and pausables: the last open details”).

## Goal

Let an app pause one set of timers, such as timers for a lesson or checkout flow, without affecting timers elsewhere on the page. Keep the existing global pause controls available.

## Proposed API

```js
const timerGroup = new SuperTimerGroup();

const timer = new SuperTimeout(showNextStep, 5000, {
  group: timerGroup,
});

timerGroup.pause();
timerGroup.resume();
```

For the first version, each timer belongs to at most one group. The `group` option is optional, so existing constructor calls keep working.

*Superseded:* the `{ group }` option and the one-group limit were dropped. The decided API is `new SuperTimerGroup(name?)` with `add()`, `remove()`, `has()`, `pause()`, `resume()`, `isPaused`, and `size`, and an item may belong to several groups:

```js
const timerGroup = new SuperTimerGroup("lesson");
const timer = new SuperTimeout(showNextStep, 5000);
timerGroup.add(timer);

timerGroup.pause();
timerGroup.resume();
```

## Proposed pause behavior

Pauses can come from the timer itself, its group, or the global pause controls. The timer should run again only after all active pause sources have resumed. Resuming a group must not restart its timers while a global pause is still active.

A group's paused state should also apply to timers created or restarted while that group is paused. Clearing or completing a timeout removes it from the group's active membership; restarting it registers it again.

## Pausables (decided direction, 2026-12-20)

Groups must also hold *pausables*: any object with `pause()` and `resume()`, such as a game loop or, through a later optional DOM add-on, media elements and CSS animations. Pausables can also join the global pause controls. The core tracks pause sources for them with the same rule as for timers: it calls `pause()` when the first source pauses the object and `resume()` when the last one lets go. Settle timers and pausables as one pause model, then build pausables and groups together. See `DESIGN_AND_DECISIONS.md`, “Pause only our own timers; freezing more comes through DOM-free pausables, then an optional add-on.”

The `{ group }` constructor option proposed above conflicts with the logged extra-arguments decision, because a trailing object would be passed to the callback. One way out is `createStopped()`, then adding the timer to the group, then `start()`. See `DESIGN_AND_DECISIONS.md`, “Keep auto-start, add `createStopped()` and `start()`.” *(Settled: the option is dropped, and `group.add()` works on running timers too, so `createStopped()` is optional. See “Timer groups: membership and lifecycle rules.”)*

## Implementation steps

1. **Settle the API and behavior contract.** Confirm the constructor option, group methods, membership rules, and how overlapping pauses behave. *(Done 2026-12-20; the constructor option was dropped.)*
2. **Update timer state management.** Track pause sources so one caller cannot unintentionally undo another caller's pause. Keep remaining time stable while several pause sources overlap. *(Done; the group holds came with step 3.)*
3. **Add `SuperTimerGroup`.** Give it `pause()` and `resume()` methods and track its active timers. Preserve existing global controls and aliases. *(Done 2026-12-21, with pausables.)*
4. **Cover lifecycle cases in the existing test suite.** Include overlapping group/global/manual pauses, timers created or restarted in a paused group, completion, clearing, callback re-entrancy, and repeated pause/resume calls. *(Done 2026-12-21: 18 new tests.)*
5. **Document and demonstrate the feature.** Add a focused example and explain when to use a group versus the existing global controls. *(README done 2026-12-21; a demo page would be a new file and needs its own yes.)*
6. **Check compatibility.** Keep the shipped code within the project's browser floor and avoid DOM dependencies.

## Completion criteria

- A timer resumes only when every pause source affecting it has resumed.
- Remaining time is preserved across pauses.
- Group membership stays correct through clear, completion, and restart.
- Existing ungrouped timers retain their current behavior.

## Decision gate

This plan does not authorize implementation. The design choices are confirmed and logged; building groups and pausables still needs its own go-ahead in chat. *(Given; both were built on 2026-12-21.)*
