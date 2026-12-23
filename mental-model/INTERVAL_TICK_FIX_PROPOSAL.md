# Proposed fix: pausing inside a `SuperInterval` tick

**Status:** Approved and applied on 2026-12-21, with two conditions from TopraksoyEarthmanTsuchimoto:
1. The existing regression tests for callback throws and for `pause()`, `clear()`, and `restart()` inside catch-up callbacks stay as they are and pass. They are byte-for-byte unchanged and green on Node 22, 24, and 26.
2. The new tests assert timing at clear points: inside each kind of callback, after pausing and resuming, and after a slow catch-up callback.

The optional rename was done (`kBeginTick`, `kBeginPeriodAfterCatchup`). The replaced comment is archived in `TRIMMED.md`. The text below is the proposal as written.

**Superseded mechanism (2026-12-21):** later that day `SuperInterval` stopped using the native `setInterval` and moved to its own drift-corrected schedule, so the native-interval code below no longer exists and `kBeginPeriodAfterCatchup` was removed. The behavior this fix introduced is kept: the period starts before the callback runs. See `DESIGN_AND_DECISIONS.md`, “`SuperInterval` keeps its own schedule, with drift correction and a `min(50 ms, delay / 2)` tolerance”.

---

## The bug

A `SuperInterval` moves the start of its period only **after** a tick's callback has finished. While the callback runs, the library still treats the old period as current, and that period has just used up its full delay. So, inside an interval callback:

- `remainingTime` reads `0` instead of the time to the next tick;
- `this.pause()`, or `pauseAllSuperTimers()`, called from the callback saves 0 ms left;
- after resuming, a tick fires about 1 ms later, one period early, and the schedule then continues from there.

It affects both kinds of tick:

- **Regular ticks** of the native `setInterval`.
- **The catch-up tick**, the first tick after `resume()`, which comes from a one-off `setTimeout` for the leftover time.

A realistic case: a game loop's interval callback detects “game over” and calls `pauseAllSuperTimers()`. When the game resumes, the loop ticks immediately instead of a full period later.

The bug predates the hold model: the 2.0.0-dev code before and after the hold model behaves the same. No existing test covers this path.

## Related open case it would also fix

`BUG_HUNT_FINDINGS.md`, finding “Slow interval callbacks can make `remainingTime` disagree with the next scheduled tick”, lists two remaining cases. This fix resolves the second:

> **The catch-up tick after `resume()`.** The library starts a fresh native interval when the catch-up callback finishes, so a slow catch-up callback shifts every later tick by its running time.

It does **not** resolve the first case, a tick that fires late (see [Not covered](#not-covered)).

---

## The proposed change

Start the new period when the tick **begins**, before the callback runs. For the catch-up tick, also start the regular native interval before the callback instead of after it.

In `supertimeout.js`, `SuperInterval`'s `[kSchedule]()`:

```diff
       if (isResume) {
         this.#timeoutID = setTimeout(() => {
           if (!this[kIsActiveToken](token)) {
             return;
           }
           this.#timeoutID = null;
-          try {
-            this[kInvokeCallback]();
-          } finally {
-            this[kOnCatchupFinally](token);
-          }
+          this[kOnCatchupFinally](token);
+          this[kInvokeCallback]();
         }, waitMs);
         return;
       }

       this.#intervalID = setInterval(() => {
         if (!this[kIsActiveToken](token)) {
           return;
         }
-        const tickStartTime = now();
-        try {
-          this[kInvokeCallback]();
-        } finally {
-          this[kOnTickFinally](token, tickStartTime);
-        }
+        this[kOnTickFinally](token, now());
+        this[kInvokeCallback]();
       }, this[kGetDelay]());
```

### Why the rest stays correct

- **Throwing callbacks.** The period is already updated before the callback runs, so a throw cannot leave stale timing. For the catch-up tick, the native interval is already running, so a throw stops only that tick, as logged in `DESIGN_AND_DECISIONS.md` (2.0.0 entry, “Throwing callbacks”). The `try/finally` blocks are no longer needed.
- **`pause()`, `clear()`, `restart()`, and `pauseAllSuperTimers()` called from the callback.** They see the new period, so a pause saves the real time to the next tick. Any of them clears the native interval that was just started, through the existing `[kClearNative]()`, so no extra interval is left ticking.
- **The token guard is unchanged.** `[kOnCatchupFinally]()` still increments the token before starting the native interval, and the guard still ignores stale native callbacks.

### Optional tidy-up in the same change

The hooks `kOnTickFinally` and `kOnCatchupFinally` no longer run in a `finally`. Rename them to match what they do, for example `kBeginTick` and `kBeginPeriodAfterCatchup`. This is internal only, with no API effect.

---

## Measurements

These were measured on 2026-12-20 with Node 26.15's fake timers (`node:test` `mock.timers`), a 100 ms `SuperInterval`, and a fake `performance.now()` that reads the mocked clock. “Next ticks at” counts milliseconds after the call named in the row. The trial fix was applied to a scratch copy only.

| Case | Current code | With the fix |
|---|---|---|
| `remainingTime` read inside a regular tick | `0` | `100` |
| `this.pause()` inside a regular tick: saved leftover | `0` | `100` |
| …then `resume()`: next ticks at | 1, 101, 201 ms | 100, 200 ms |
| `pauseAllSuperTimers()` inside a regular tick: saved leftover | `0` | `100` |
| …then `resumeAllSuperTimers()`: next ticks at | 1, 101, 201 ms | 100, 200 ms |
| `remainingTime` read inside the catch-up tick | `0` | `100` |
| `this.pause()` inside the catch-up tick, then `resume()`: next ticks at | 1, 101, 201 ms | 100, 200 ms |
| Catch-up callback that runs for 30 ms: later ticks, counted from when the callback returns | 100, 200 ms (the whole schedule shifts by 30 ms) | 70, 170 ms (100 ms after the catch-up tick **began**, as with a native `setInterval`) |

All 47 tests in `test/supertimeout.test.js` at the time passed against the trial fix, including “SuperInterval throwing callback keeps startTime accurate”.

### How to reproduce

Save this as a `.test.js` file outside `test/`, point `LIB` at a copy of `supertimeout.js`, and run `node --test <file>`. It prints one JSON line with the values in the table.

```js
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const file = process.env.LIB;
function load(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const ctx = { setTimeout, clearTimeout, setInterval, clearInterval, Date, performance: { now: () => Date.now() } };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx);
  return ctx;
}
// The ms (after the call) at which each later tick fired, over 250 ms.
function after(t, getTicks) {
  const out = []; let last = getTicks();
  for (let ms = 1; ms <= 250; ms++) { t.mock.timers.tick(1); if (getTicks() !== last) { out.push(ms); last = getTicks(); } }
  return out.join(",");
}
test("cases", (t) => {
  const r = {};
  { const ctx = load(t); let n = 0, inside;
    const iv = new ctx.SuperInterval(function () { n++; if (n === 1) { inside = this.remainingTime; this.pause(); } }, 100);
    t.mock.timers.tick(100); r.steadyInside = inside; r.steadySaved = iv.remainingTime; iv.resume(); r.steadyAfterResume = after(t, () => n); iv.clear(); t.mock.timers.reset(); }
  { const ctx = load(t); let n = 0;
    const iv = new ctx.SuperInterval(function () { n++; if (n === 1) ctx.pauseAllSuperTimers(); }, 100);
    t.mock.timers.tick(100); r.pauseAllSaved = iv.remainingTime; ctx.resumeAllSuperTimers(); r.pauseAllAfterResume = after(t, () => n); iv.clear(); t.mock.timers.reset(); }
  { const ctx = load(t); let n = 0, inside;
    const iv = new ctx.SuperInterval(function () { n++; if (n === 1) { inside = this.remainingTime; this.pause(); } }, 100);
    t.mock.timers.tick(40); iv.pause(); iv.resume(); t.mock.timers.tick(60); r.catchupInside = inside; r.catchupSaved = iv.remainingTime; iv.resume(); r.catchupAfterResume = after(t, () => n); iv.clear(); t.mock.timers.reset(); }
  { const ctx = load(t); let n = 0;
    const iv = new ctx.SuperInterval(function () { n++; if (n === 1) t.mock.timers.setTime(Date.now() + 30); }, 100);
    t.mock.timers.tick(40); iv.pause(); iv.resume(); t.mock.timers.tick(60); r.slowCatchupNextTicks = after(t, () => n); iv.clear(); t.mock.timers.reset(); }
  console.log(JSON.stringify(r));
});
```

---

## What changes for users

- `remainingTime` read inside an interval callback gives the time to the next tick (`delay`), not `0`. This is a correction, but code that relied on reading `0` there would behave differently.
- Pausing from inside an interval callback, directly or through pause-all, keeps the real time to the next tick.
- After a slow catch-up callback, later ticks stay on the schedule that began with the catch-up tick.
- No API change and no compatibility impact: the change only reorders existing code, well within Chrome 96 / Firefox 115.

## Not covered

**A tick that fires late** (the first remaining case in `BUG_HUNT_FINDINGS.md`). After a tick that runs late, for example right after an over-long callback, Chrome and Edge keep the original grid of the native `setInterval`, while Node and Firefox time the next tick from the late one. Making all engines agree would need the library to schedule every tick itself, with chained `setTimeout`s instead of `setInterval`. That is a separate design choice and is not part of this proposal.

---

## Plan if approved

1. **Tests first.** Assert timing at clear points: inside each kind of callback (regular and catch-up), after pausing (directly or through pause-all) and resuming, and after a slow catch-up callback. Confirm each fails on the current code. *(Done as four tests, each checking `remainingTime` inside the callback or after it, then the tick count at 99 ms and at 100 ms after resuming.)*
2. **Apply the change** above, with the optional rename if wanted.
3. **Run the tests** on Node 22, 24, and 26.
4. **Rerun the headless browser check** (Chrome, Edge, Firefox; page and Web Worker).
5. **Documents.**
   - `BUG_HUNT_FINDINGS.md`: record the tick-callback bug as found and resolved, and mark the catch-up case resolved.
   - `CHANGELOG.md`: add a line under Fixed.
   - `TODO.md`: note it, if an item fits.
