# Trimmed comments and narrative archive

Text removed from `supertimeout.js` during refactors is archived here so design history and notes can be restored if needed.

---

## 2026-12-22 — Older comments that were not archived when they were removed

Collected from every version of `supertimeout.js` in the Git history, newest removal first. Where a comment shared a line with code, the whole line is kept. To see one in place, run `git show <commit>:supertimeout.js` with the “Last present in” commit.

Left out: the earlier license lines of the file header, by the owner's choice (see `DESIGN_AND_DECISIONS.md`, “Copies carry `LICENSE`, and the shipped files carry a copyright notice”), and the old version-number lines.

### Removed on 2026-12-22 by `72ddda5` (“Add supertimeout-extras.js; add clearer names for addSuperPausable”)

Last present in `ce7137e`.

- Near the top of the file: `const globalPausables = new Set(); // items added with addSuperPausable()`
- Before `function syncAllPausables(caller) {`: `// The global pause can change only pausables added with addSuperPausable().`

### Removed on 2026-12-22 by `8720068` (“Keep SuperInterval's rate in hidden tabs; record device checks”)

Last present in `68428e2`.

- Before `const LATE_TICK_TOLERANCE_MS = 50;`: `// An interval tick this late or less is caught up; capped at delay / 2 per timer.`
- Before `[kBeginTick](tickTime) {`: `// The next tick is due one delay after this one was due; a tick later than the tolerance`
- Before `[kBeginTick](tickTime) {`: `// restarts the schedule from when it ran.`

### Removed on 2026-12-20 by `d37047a` (“Fix timer state machine, encapsulate internals, add tests, LICENSE, and CHANGELOG”)

Last present in `95bdc40`.

- In the file header: `// author  : Manheart G. W. Earthman a.k.a. B. A. Bilgekılınç Topraksoy a.k.a. 土本 智一勇夫剛志`
- Before `var listOfAllTickingSuperTimers = [];`: `// Array to hold all ticking SuperTimeouts and SuperIntervals`
- Before `class SuperTimeout {`: `// SuperTimeout class`
- In `SuperTimeout.constructor`: `delay = Math.ceil(delay); // In case of decimal numbers round them up to the nearest integer`
- In `SuperTimeout.constructor`: `this.callback = callback; // Callback function to execute when timeout completes`
- In `SuperTimeout.constructor`: `this.delay = delay; // Delay duration for the timeout`
- In `SuperTimeout.constructor`: `this.timeoutID = null; // So that we can refer to the timeout. NOTE THAT this will immediately be overwritten by start()`
- In `SuperTimeout.constructor`: `this.intervalID = null; // EVEN THOUGH: This is never used inside SuperTimeout it has to exist here to be able to get used by SuperInterval down below`
- In `SuperTimeout.constructor`: `this.startTime = null; // So that we will take note when the timeout started. NOTE THAT this will immediately be overwritten by start()`
- In `SuperTimeout.constructor`: `this.remainingTime = delay; // Remaining time for the timeout to complete`
- In `SuperTimeout.constructor`: `this.isPaused = false; // Flag to track if timeout is already paused`
- In `SuperTimeout.constructor`: `this._start(); // Start the timeout`
- Before `listOfAllTickingSuperTimers.push(this);`: `// Add the new SuperTimeout instance to the listOfAllTickingSuperTimers array`
- In `SuperTimeout.constructor`: `listOfAllTickingSuperTimers.push(this); // Enlist`
- At the end of the constructor: `} // END OF constructor`
- Before `_set() {`: `// Method to create a setTimeout`
- In `SuperTimeout._set`: `this.timeoutID = null; // Indicates that the timer has completed or is reset and cleans up its reference`
- In `SuperTimeout._set`: `this.startTime = Date.now(); // Take note when the timeout started to be able to calculate the remaining time when pause() fires`
- Before `_start() {`: `// Check if it is OK to start and call set() if it is`
- In `SuperTimeout._start`: `if (this.timeoutID || this.startTime || this.remainingTime === 0) { // Prevent creation of redundant timeouts`
- In `SuperTimeout._start`: `throw new Error("SuperTimeout is either already ticking or has completed"); // As long as the start() method stays private this should never show unless there is a bug in this js file`
- Before `pause() {`: `// Pause if it is OK to pause`
- In `SuperTimeout.pause`: `return; // Do nothing if is already paused or if has completed or is reset`
- In `SuperTimeout.pause`: `const elapsedTime = Date.now() - this.startTime; // Calculate how much time has passed to get ready for unpausing with the new remaining time value`
- Before `resume() {`: `// Unpause if was paused`
- In `SuperTimeout.resume`: `return; // Do nothing if is not paused or if has completed or is reset`
- In `SuperTimeout.resume`: `this._set(); // Note that here it is OK to omit this.isPaused = false; because _set() is called immediately`
- Before `_reset() {`: `// Reset the timeout`
- In `SuperTimeout._reset`: `this.startTime = null; // Will be set to Date.now() by start() // NOTE THAT we could use this as an alternative way to prevent pause() from firing on a reset timer instead of using this.timeoutID = null`
- Before `restart() {`: `// Restart the timeout`
- In `SuperTimeout.restart`: `if (index === -1) { // Such a timer doesn't exist in the list » Because it has either completed or was cleared whichever made getLost() fire`
- In `SuperTimeout.restart`: `listOfAllTickingSuperTimers.push(this); // MUST: Reenter the list now that restart() has fired`
- In `SuperTimeout.restart`: `} else { // Such a timer already exists in the list » Because it is still ticking`
- In `SuperTimeout.restart`: `// Do nothing`
- Before `_getLost() {`: `// Remove the timeout from the list`
- On the method: `_getLost() { // Method better be private`
- In `SuperTimeout._getLost`: `if (index !== -1) { // Check if it exists in the list`
- In `SuperTimeout._getLost`: `listOfAllTickingSuperTimers.splice(index, 1); // Remove self from the list`
- At the end of the SuperTimeout class: `} // END OF SuperTimeout class`
- Before `class SuperInterval extends SuperTimeout {`: `// SuperInterval class`
- In `SuperInterval.constructor`: `super(callback, delay); // Note that: This would invoke the parent _start() if the local _start() didn't exist`
- In `SuperInterval.constructor`: `// Note that enlisting in listOfAllTickingSuperTimers is done via parent constructor using super() as soon as a new SuperInterval is created`
- Before `_start() {`: `// OVERRIDE THE PARENT: Check if it is OK to start and call set() if it is`
- Before `if (this.intervalID) {`: `// When is it OK to start the interval?`
- In `SuperInterval._start`: `if (this.intervalID) { // Only _reset() will set intervalID back to null » Until then _start cannot fire to create redundant intervals`
- In `SuperInterval._start`: `// We don't need "return;" because we have "throw"`
- Before `_set() {`: `// OVERRIDE THE PARENT: Method to create a setInterval`
- On the method: `_set() { // This method better be private`
- In `SuperInterval._set`: `this.callback(); // Execute the callback function`
- In `SuperInterval._set`: `this.startTime = Date.now(); // Take note when the interval REstarted i.e. TICKED`
- In `SuperInterval._set`: `this.startTime = Date.now(); // Take note when the interval first started`
- Before `pause() {`: `// OVERRIDE THE PARENT: Pause if it is OK to pause`
- In `SuperInterval.pause`: `return; // Do nothing if is already paused or is reset`
- In `SuperInterval.pause`: `} // In case was paused and unpaused then repaused`
- In `SuperInterval.pause`: `} // In case has never been paused before`
- In `SuperInterval.pause`: `const elapsedTime = Date.now() - this.startTime; // Calculate how much time has passed since start (t=0) or the last TICK`
- Before `resume() {`: `// OVERRIDE THE PARENT: Unpause if was paused`
- In `SuperInterval.resume`: `return; // Do nothing if is not paused or is reset`
- Before `this.timeoutID = setTimeout(() => {`: `// CAUTION: Do not use classical function declarations inside setTimeouts and setIntervals when working with classes » It breaks the usage of the «this» keyword. Use arrow functions instead.`
- Before `this.startTime = Date.now();`: `// Here in this case, since _set() IS NOT CALLED IMMEDIATELY we have to do the following`
- In `SuperInterval.resume`: `this.startTime = Date.now(); // Take note when it was unpaused`
- Before `_reset() {`: `// super magic`
- In `SuperInterval._reset`: `super._reset(); // Perform the same resetting procedure in SuperTimeout`
- In `SuperInterval._reset`: `if (this.intervalID) { // With the addition of the task of removing the interval`
- In `SuperInterval._reset`: `this.intervalID = null; // Indicates that the timer has completed or is reset`
- In `SuperInterval._reset`: `// restart() _getLost() clear() will be identical so we don't override them`
- At the end of the SuperInterval class: `} // END OF SuperInterval class`
- Before `function pauseAllSuperTimers() {`: `// Call these functions to PAUSE-UNPAUSE ALL SuperTimeout and SuperInterval instances`
- Before `for (const timer of listOfAllTickingSuperTimers) {`: `// Iterate through listOfAllTickingSuperTimers to pause all active SuperTimers`
- Before `for (const timer of listOfAllTickingSuperTimers) {`: `// Iterate through listOfAllTickingSuperTimers to unpause all active SuperTimers`

### Removed on 2026-12-15 by `95bdc40` (“Record the upgrade plan and agent rules”)

Last present in `1d91ee0`.

- In the file header: `// author  : Manheart Earthman a.k.a. B. A. Bilgekılınç Topraksoy a.k.a. 土本 智一勇夫剛志`

### Removed on 2024-04-10 by `1d91ee0` (“GET THIS AND USE IT”)

Last present in `fbd6766`.

- In the file header: `// author  : Manheart Earthman a.k.a. B. A. Bilgekılınç Topraksoy a.k.a 土本 智一勇夫剛志`

### Removed on 2024-04-10 by `892ef1f` (“GET THIS AND USE IT”)

Last present in `8200c5d`.

- Before `super(callback, delay);`: `// this.intervalID = null; // OH MY GOODNESS: This line causes error if it comes before super() and it causes another error if it comes after super()`
- In `SuperInterval.pause`: `} // In case was paused and unpaused`

### Removed on 2024-04-09 by `fa763e5` (“debug”)

Last present in `d61cb69`.

- Before `this.intervalID = null;`: `// Note that enlisting in listOfAllTickingSuperTimers is done via super as soon as a new SuperInterval is created`

### Removed on 2024-04-09 by `f682859` (“GET THIS AND USE IT”)

Last present in `6647333`.

- In `SuperTimeout._start`: `throw new Error("SuperTimeout is either already ticking or has completed"); // This should never show unless there is a bug in this js file as long as the start() method stays private`

### Removed on 2024-04-09 by `6647333` (“A much better supertimeout.js”)

Last present in `816b51e`.

- In `SuperTimeout.pause`: `return; // Do nothing if already paused or completed`
- In `SuperTimeout.resume`: `this.getLost(); // Get removed from the listOfAllTickingSuperTimers array`
- In `SuperTimeout.restart`: `listOfAllTickingSuperTimers.push(this); // Reenter the list if restart happens after clearance`
- On the method: `getLost() { // Submit resignation, quit and leave`
- Before `start() {`: `// Override start() method of SuperTimeout`
- Before `resume() {`: `// Override resume() method of SuperTimeout`
- In `SuperInterval.resume`: `return; // Do nothing if not paused or completed`
- In `SuperInterval.resume`: `this.restart(); // Call restart to restart the timer`

### Removed on 2024-04-08 by `816b51e` (“Comments revised”)

Last present in `e074f3b`.

- Before `listOfAllTickingSuperTimers.push(this);`: `// Automatically add the new SuperTimeout instance to the listOfAllTickingSuperTimers array`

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
