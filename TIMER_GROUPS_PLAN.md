# Timer Groups Plan

**Status:** Proposed plan; implementation has not started.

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

## Proposed pause behavior

Pauses can come from the timer itself, its group, or the global pause controls. The timer should run again only after all active pause sources have resumed. Resuming a group must not restart its timers while a global pause is still active.

A group's paused state should also apply to timers created or restarted while that group is paused. Clearing or completing a timeout removes it from the group's active membership; restarting it registers it again.

## Implementation steps

1. **Settle the API and behavior contract.** Confirm the constructor option, group methods, membership rules, and how overlapping pauses behave.
2. **Update timer state management.** Track pause sources so one caller cannot unintentionally undo another caller's pause. Keep remaining time stable while several pause sources overlap.
3. **Add `SuperTimerGroup`.** Give it `pause()` and `resume()` methods and track its active timers. Preserve existing global controls and aliases.
4. **Cover lifecycle cases in the existing test suite.** Include overlapping group/global/manual pauses, timers created or restarted in a paused group, completion, clearing, callback re-entrancy, and repeated pause/resume calls.
5. **Document and demonstrate the feature.** Add a focused example and explain when to use a group versus the existing global controls.
6. **Check compatibility.** Keep the shipped code within the project's browser floor and avoid DOM dependencies.

## Completion criteria

- A timer resumes only when every pause source affecting it has resumed.
- Remaining time is preserved across pauses.
- Group membership stays correct through clear, completion, and restart.
- Existing ungrouped timers retain their current behavior.

## Decision gate

This plan does not authorize implementation. Confirm the design choices in chat before implementation or adding a design-log entry.
