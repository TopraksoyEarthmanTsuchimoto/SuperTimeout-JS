# Trimmed comments and narrative archive

Text removed from `supertimeout.js` during refactors is archived here so design history and notes can be restored if needed.

---

## 2026-12-21 — `SuperInterval` keeps its own schedule

Replaced in `supertimeout.js` when `SuperInterval` stopped using the native `setInterval` and moved to its own drift-corrected chain of `setTimeout`s (see `DESIGN_AND_DECISIONS.md`, 2026-12-21). The hook `kBeginPeriodAfterCatchup` and the helper `kGetDelay` were removed; the catch-up tick after `resume()` now goes through the same `[kBeginTick]()` as every other tick.

- On `[kBeginTick](token, tickStartTime)`: `// Runs before the callback, so the callback already sees the new period (native setInterval also times the next tick from when this one starts).`
- On `[kBeginPeriodAfterCatchup](token)`: `// Runs before the catch-up callback and starts the regular native interval from this moment.`

---

## 2026-12-21 — Interval period starts before the tick's callback runs

Replaced in `supertimeout.js` when `SuperInterval` moved the start of each period (regular ticks and the catch-up tick) to before the callback instead of a `finally` after it (see `INTERVAL_TICK_FIX_PROPOSAL.md`). The hooks `kOnTickFinally` / `kOnCatchupFinally` were renamed `kBeginTick` / `kBeginPeriodAfterCatchup`.

- In `[kOnTickFinally]()`: `// Native setInterval times the next tick from when this one started, even if the callback was slow or threw.`

---

## 2026-12-20 — Interval period starts when the tick begins

Replaced in `supertimeout.js`, `[kOnTickFinally]()`, when `SuperInterval` changed from recording the period start after the callback finished to recording it when the tick began:

- `// Native setInterval keeps ticking after a callback throws; keep startTime current unless cancelled/paused/restarted.`

---

## 2026-12-19 — Step 1 correctness refactor (state enum, clamping, `finally` cleanup)

Archived from `supertimeout.js` when replacing `timeoutID` / `intervalID` / `isPaused` lifecycle checks with an explicit `status` state machine:

### Removed `DEBUG` inline comments
- `pause() { // DEBUG top.console.log("pause() method of SuperTimeout fired while this.timeoutID = " + this.timeoutID);`
- `if (this.isPaused || !this.timeoutID) { // DEBUG top.console.log("Cannot pause the SuperTimeout because this.isPaused = " + this.isPaused + " OR !this.timeoutID = " + (!this.timeoutID));`
- `_reset() { // DEBUG top.console.log("_reset() fired in parent");`
- `restart() { // DEBUG top.console.log("restarting...");`
- `clear() { // DEBUG top.console.log("clearing... » fired by parent method");`
- `// DEBUG top.console.log("Overrider _set method of SuperInterval fired. Will now set the interval");`
- `this.intervalID = setInterval(() => { // DEBUG top.console.log("TICK HAPPENED and before callback this.intervalID = " + this.intervalID);`
- `// DEBUG top.console.log("TICK HAPPENED and after callback this.intervalID = " + this.intervalID);`
- `// DEBUG top.console.log("And now this.intervalID = " + this.intervalID);`
- `pause() { // DEBUG top.console.log("Overrider pause method of SuperInterval fired. " + "Now this.intervalID = " + this.intervalID);`
- `if (this.isPaused || !this.intervalID) { // DEBUG top.console.log("Cannot pause because this.isPaused = " + this.isPaused + " OR " + " !this.intervalID = " + (!this.intervalID));`
- `// DEBUG top.console.log("This must be at least the 2nd pause. Before clearing the timeout: this.timeoutID = " + this.timeoutID);`
- `// DEBUG top.console.log("After clearing the timeout: this.timeoutID = " + this.timeoutID);`
- `// DEBUG top.console.log("interval is cleared and now this.intervalID = " + this.intervalID);`
- `this.remainingTime -= elapsedTime; // DEBUG top.console.log("When paused remaining time for the next tick was = " + this.remainingTime);`
- `resume() { // DEBUG top.console.log("Overrider resume() fired!");`
- `if (!this.isPaused || !this.intervalID) { // DEBUG top.console.log("Cannot resume because !this.isPaused = " + (!this.isPaused) + " OR " + " !this.intervalID = " + (!this.intervalID));`
- `_reset() { // DEBUG top.console.log("Overrider _reset() fired!");`

### Removed narrative comments in `SuperTimeout._reset()`
```js
// SUPERTIMERS START TICKING AS SOON AS THEY ARE CREATED! » Therefore it is impossible to fire reset() before timer's first activation
// -
// What happens when a running timer is reset: It is stopped using clearTimeout and returned to its initial state, in this case
// resume() will have no effect as (!this.isPaused || !this.timeoutID) will evaluate to (true || true)
// pause() will have no effect as (this.isPaused || !this.timeoutID) will evaluate to (false || true)
// start() will now be able to start the timer as this.remainingTime won't be 0 anymore (it was set to 0 when timer completed)
// -
// What happens when reset() fires when timer is paused: As this.timeoutID will still exist after pause() executes, reset() will try to clear the timer that has already been cleared. In JavaScript this is a safe practice.
// NEVERTHELESS: Once reset() executes this.timeoutID will be null so neither pause() nor resume() will have any effect
// start() will be able to take action as now this.startTime will be null
// start() will now tick from the beginning as this.remainingTime value that was calculated by pause() will be discarded
// -
// What happens when start() fires after pause() but before reset() » This will have no effect as this.remainingTime will still be a nonzero value
// -
// What happens when reset() fires after the timer is complete: All properties will return back to their defaults
// start() will be able to create a fresh new timeout which then will tick from the beginning
// -
// What happens when start() fires after the timer is complete i.e. without reset()
// start() will have no effect as (this.remainingTime === 0 || this.startTime) will evaluate to (true || true)
// Can this.remainingTime equal to 0 while this.startTime is null or false? As of April 2024 it looks like the answer is NO.
// BECAUSE: Only the reset() method modifies this.startTime and sets it to null but at the same time it sets this.remainingTime back to this.delay which is a nonzero value
```

### Removed constructor / inheritance notes in `SuperInterval`
```js
// STUDY EXTENDING AND OVERRIDING: https://javascript.info/class-inheritance#the-extends-keyword
// NOTE: Had we not added anything to the constructor, we could omit it » https://javascript.info/class-inheritance#overriding-constructor
// PHEW: this.intervalID = null; // WHAT A BUG: This line causes error if it comes before super() and it causes another error if it comes after super()
// What happens if it comes before super() » https://javascript.info/class-inheritance#overriding-constructor
// What happens if it comes after super() » It missets the value of this.intervalID to null right after it is given a value like 1,2,3 inside the overrider _set() below
// Solution: Relocate it to the parent even if it is never used there! REMEMBER: It must execute before the _start() method in parent, NOT AFTER!
```
