# SuperTimeout-JS
Ever wished you could pause and resume all the timers in your app?

With this JavaScript library, you can replace selected `setTimeout`s and `setInterval`s with `SuperTimeout`s and `SuperIntervals`, then pause or resume those timers together.

It pauses only its own timers, not the whole page: CSS animations, audio and video, `requestAnimationFrame` loops, regular `setTimeout`s and `setInterval`s, and network requests keep running unless your code pauses them too (see the tips at the end of [Warning](#warning)).

> **Version note:** This README describes version 2.0.0, which is still in development. See [Installation](#installation) for how to load it, and [Upgrading from 1.0](#upgrading-from-10) if your code was written for 1.0.

## Examples
[See a demo of SuperTimeout, the pausable version of setTimeout](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/supertimeout_example.html) (See supertimeout_example.html)

[See a demo of SuperInterval, the pausable version of setInterval](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/superinterval_example.html) (See superinterval_example.html)

## Usage
Creating a `SuperTimeout` is much like creating a `setTimeout`. Just remember to use `new`:
```
new SuperTimeout(doSomething, 2000);
```
`SuperInterval` works the same way as `setInterval`:
```
new SuperInterval(doSomething, 2000);
```
As with `setTimeout` and `setInterval`, any extra arguments are passed to the callback each time it runs, including after `.restart()`:
```
new SuperTimeout(showScore, 1000, player, 42); // later calls showScore(player, 42)
```
Inside the callback, `this` is the timer itself, so a regular `function` callback can call `this.restart()` or `this.clear()`. Native timers set `this` differently, and arrow functions keep the `this` of the code around them.
This can be especially useful when one timeout starts the next:
```
new SuperTimeout(doSomething, 3000);
function doSomething() {
  console.log("First task complete!");
  new SuperTimeout(doOneMoreThing, 4000);
}
function doOneMoreThing() {
  console.log("Second task complete!");
  new SuperTimeout(doTheNextOtherThing, 5000);
}
function doTheNextOtherThing() {
  console.log("Third task complete!");
  // The next step can start another SuperTimeout.
}
```
Each timeout can start another, so a chain like this can be paused with `pauseAllSuperTimers()`.

End that global pause with `resumeAllSuperTimers()` (`unpauseAllSuperTimers()` is also available as an alias). Timers you paused one by one with `.pause()` stay paused; see [Pausing one timer and pausing all](#pausing-one-timer-and-pausing-all).

These functions only affect `SuperTimeout`s and `SuperIntervals`. Regular `setTimeout`s and `setInterval`s keep running.

To control a timer individually, save it in a variable:
```
const oneParticularTimer = new SuperTimeout(doSomething, 3000);
```
You can then call `.pause()`, `.resume()`, `.clear()`, or `.restart()` on it.

### Pausing one timer and pausing all
A timer's own `.pause()` and the global `pauseAllSuperTimers()` are separate pauses. A timer runs only when neither holds it:
* `resumeAllSuperTimers()` ends the global pause but does not undo a timer's own `.pause()`.
* A timer's `.resume()` releases its own pause but does not end the global pause.
* The global pause lasts until `resumeAllSuperTimers()`. A timer created, started, or restarted during it starts paused, and runs once the global pause ends.

```
const music = new SuperInterval(playNextNote, 500);
music.pause();            // the player paused the music
pauseAllSuperTimers();    // the game opens its menu
resumeAllSuperTimers();   // the menu closes: the music stays paused
music.resume();           // the player resumes it
```
If one timer must keep running while everything else is paused, say so explicitly:
```
pauseAllSuperTimers();
countdown.resume({ ignoreGlobalPause: true }); // runs through this global pause only
```
This also releases the timer's own pause. The exception lasts until the current global pause ends, even if the timer is paused, resumed, or restarted in between; the next `pauseAllSuperTimers()` holds it again. Without a global pause, `resume({ ignoreGlobalPause: true })` is just `resume()`. Any other option, or a value other than `true` or `false`, throws an error.

To see what is holding a timer, call `.getPausedBy()`. It returns a frozen snapshot such as `{ self: false, global: true, groups: [] }`: `self` for the timer's own `.pause()`, `global` for the global pause, and `groups` (always empty for now; reserved for timer groups). Each call returns a new snapshot, and changing it is not possible. Idle, completed, and cleared timers report nothing holding them.

### Creating a timer that waits
A timer made with `new` starts at once. To set one up now and start it later, use `createStopped`, which takes the same arguments:
```
const hintTimer = SuperTimeout.createStopped(showHint, 5000, "lesson 3");
// ...later, for example when the user taps Start:
hintTimer.start();
```
`SuperInterval.createStopped()` works the same way. Until `.start()` is called, the timer's `status` is `"idle"`, and `pauseAllSuperTimers()` and `resumeAllSuperTimers()` leave it alone. `.pause()` and `.resume()` do nothing to it either. `.restart()` also starts it, and `.clear()` cancels it. If it starts during a global pause, it starts paused.
## Methods
Call `.start()`, `.pause()`, `.resume()`, `.clear()`, `.restart()`, or `.getPausedBy()` on either timer type.

`.start()`, `.pause()`, and `.resume()` return `true` if the call changed something and `false` if it changed nothing:
* `.start()` returns `true` when it starts an `"idle"` timer (one made with `createStopped`), even if a global pause holds the timer at once.
* `.pause()` returns `true` when it adds the timer's own pause, even if the global pause already holds the timer.
* `.resume()` returns `true` when it releases the timer's own pause, or, with `{ ignoreGlobalPause: true }`, when it lets the timer run through the current global pause.

A `true` does not always mean the timer is now running, because another pause may still hold it. Check `status` or `.getPausedBy()` for that.

Calling `.start()` on a timer that `new` already started, or on one that has completed or been cleared, is usually a mistake, so it also prints one warning (`console.warn`) for that timer. The warning says what is holding the timer and which call would release it, for example:
```
SuperTimeout.start() was ignored: new already started this timer, and it is paused by the global pause (resumeAllSuperTimers() ends the global pause). Use SuperTimeout.createStopped() for a timer that waits for start().
```
Calling `.start()` again on a timer you started with `.start()` or `.restart()` stays silent. `.pause()` and `.resume()` never warn, so pausing or resuming twice is harmless.
## Properties
`remainingTime` gives the timer's remaining time in milliseconds. It is a whole number, rounded up. It updates while the timer is running and stays fixed while it is paused. Example: `oneParticularTimer.remainingTime`.

Remaining time is measured with `performance.now()`, or `Date.now()` where `performance.now()` is not available. With `performance.now()`, changing the computer's clock does not change the remaining time. In background tabs and while the device sleeps, timers behave the way the browser or Node makes them behave. SuperTimeout cannot make them fire on time there (see [Timer limits](#timer-limits)).

These read-only properties are also available on both timer types:
* `status`: `"idle"` (made with `createStopped` and not started yet), `"running"`, `"paused"`, `"cleared"`, or `"completed"`.
* `delay`: the delay in milliseconds, rounded up to a whole number.
* `isPaused`: `true` while the timer is paused.

`getActiveSuperTimerCount()` returns how many timers are currently running or paused. Idle timers are not counted.

The delay must be a number greater than `0` and no larger than `2147483647` (about 24.8 days). Any other value throws an error.

### How `SuperInterval` keeps time
`SuperInterval` keeps its own schedule instead of using `setInterval`, so it behaves the same in every browser and in Node. Each tick is due one `delay` after the previous tick was due:
* A tick that runs a little late, by no more than 50 ms (or half the delay, if that is smaller), counts as normal timer imprecision. The next tick comes that much sooner, so the interval keeps its rate.
* A tick that runs later than that, for example after a slow callback or while the page is busy, restarts the schedule. The next tick comes a full `delay` after it, and later ticks move back. Missed ticks are never fired in a burst.

`remainingTime` always tells when the next tick is due, so inside a tick that ran 10 ms late it reads `delay - 10`, and pausing there keeps that time.

Browsers can still hold timers back, for example in background tabs or while the device sleeps. For a clock or a countdown that must show the real time that has passed, work it out from `performance.now()` or `Date.now()` on each tick instead of counting ticks.

If you test your code with Node's fake timers (`mock.timers` in `node:test`), advance the clock one period at a time. Those fake timers run everything due within one `tick()` at that tick's end time, so to `SuperInterval` a single `tick(1000)` looks like one very late tick. With a 100 ms interval it gives 1 callback, where the native `setInterval` gives 10.

### Timer limits
Both timer types run on the browser's or Node's own `setTimeout`, so they can never fire sooner or more precisely than it allows:
* **Short delays have a minimum.** Once timers have been set from inside timer callbacks a few times in a row, browsers wait at least about 4 ms, even for a shorter delay (on Windows, sometimes closer to 16 ms). Every `SuperInterval` tick is set from inside the previous one, so an interval with a delay under 4 ms ticks about every 4 ms at most. Node has no such rule, but waits at least 1 ms.
* **Timers run a little late.** On Windows, timers in Chrome, Edge, and Node often run up to about 16 ms late. With a delay of 32 ms or more, `SuperInterval` catches up lateness this small, so it does not add up over many ticks. With a shorter delay, a tick that late can be more than half the delay late, which restarts the schedule (see the rule above).
* **Hidden tabs slow timers down.** While a tab is hidden, browsers run its timers about once a second at most. After a while hidden, Chrome and Edge can slow repeating timers, including the native `setInterval` and every `SuperInterval`, to once a minute. Mobile browsers may stop a background tab completely. A `SuperTimeout` then fires late. A `SuperInterval` ticks as often as the browser lets it and does not fire the missed ticks when the tab is shown again.
* **Only one callback runs at a time.** A page or a worker runs one piece of JavaScript at a time, so a slow callback, or any other long task, delays every timer that falls due meanwhile.

While a timer is overdue, its `remainingTime` reads `0` until the callback runs.

See the [source code](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/main/supertimeout.js).
## Warning
One difference to remember when clearing timers:
* Calling `clearTimeout(undefined)` or `clearInterval(undefined)` is allowed.
* Calling `.clear()` on an undefined variable throws an error.

If a timer variable might not hold a timer yet, for example when a Stop button can be pressed before the timer starts, use optional chaining (`?.`):
```
let oneParticularTimer; // not started yet

oneParticularTimer?.clear(); // does nothing instead of throwing
```
`?.` calls the method only if the value on its left is not `undefined` or `null`. Otherwise it skips the call and nothing happens. It works the same way with `.pause()`, `.resume()`, and `.restart()`.

`?.` cannot help with a variable that was never declared (no `let`, `const`, or `var` anywhere); that still throws a `ReferenceError`. Browsers released before 2020 (before Chrome 80 or Firefox 74) do not understand `?.`. For those, write `if (oneParticularTimer) { oneParticularTimer.clear(); }` instead.

To freeze the rest of an app too, pause its audio and video along with your super timers. You can pause CSS animations by setting their `animationPlayState` to `"paused"`.
## Installation
Get `supertimeout.js`, host it with your own files, and include it in your HTML like,
```
<script src="/the/path/to/supertimeout.js">/*Pausable timeouts and intervals*/</script>
```
`supertimeout.js` on the `main` branch is the in-development 2.0.0 described here, and it can change until 2.0.0 is released.

A CDN link that names a fixed version will be published with the 2.0.0 release.

Loading `supertimeout.js` more than once on the same page is safe, for example when a plugin brings its own copy. The first copy that loads is kept and the later ones do nothing, so `pauseAllSuperTimers()` still reaches every timer. If a later copy is a different version, a warning appears in the browser console naming both versions.

Do not load `@main` from a CDN. It follows the `main` branch, so your page would switch versions without warning. Older copies of this README suggested `@main`. If your page uses it, it already receives the in-development 2.0.0. See [Upgrading from 1.0](#upgrading-from-10), and switch to a copy you host yourself or to the 2.0.0 link once it is published.

## Upgrading from 1.0
Version 2.0.0 fixes several timing bugs (see [CHANGELOG.md](./CHANGELOG.md)) and changes some of the API. If your code was written for 1.0, check these:

| In 1.0 | In 2.0 |
|---|---|
| The global array `listOfAllTickingSuperTimers` | Removed. Use `getActiveSuperTimerCount()` to count timers that are running or paused. Keep using `pauseAllSuperTimers()` and `resumeAllSuperTimers()` to control them all. |
| `unpauseAllSuperTimers()` | Still works. `resumeAllSuperTimers()` is the new main name. |
| `remainingTime` changed only when the timer was paused, and you could assign to it | Read-only. It counts down while the timer runs, stays fixed while it is paused, and is `0` once the timer has completed or been cleared. |
| `delay` and `isPaused` were ordinary properties | Read-only. Assigning to them has no effect, or throws an error in strict-mode code. |
| `callback`, `timeoutID`, `intervalID`, `startTime`, and the methods `_start()`, `_set()`, `_reset()`, `_getLost()` | Private. They can no longer be reached from outside. |
| `SuperInterval` counted as a `SuperTimeout` (`interval instanceof SuperTimeout` was `true`) | It no longer does. Use `instanceof SuperInterval` to recognize intervals. |
| A delay of `NaN`, `Infinity`, or more than `2147483647` ms was accepted and fired almost immediately | It throws an error. |
| `unpauseAllSuperTimers()` also resumed timers you had paused one by one | It ends only the global pause. A timer you paused with `.pause()` stays paused until its own `.resume()`. |
| A timer's `.resume()` ran it even during `pauseAllSuperTimers()` | It releases only the timer's own pause. Use `.resume({ ignoreGlobalPause: true })` to run it through a global pause. |
| `pauseAllSuperTimers()` paused only the timers that existed at that moment | The global pause lasts until `resumeAllSuperTimers()`. Timers created, started, or restarted during it start paused. |
| `SuperInterval` ran on the browser's `setInterval`, so its timing after a late tick differed between browsers | It keeps its own schedule, the same everywhere (see [How `SuperInterval` keeps time](#how-superinterval-keeps-time)). |

New in 2.0: `resumeAllSuperTimers()`, `getActiveSuperTimerCount()`, the `status` property (see [Properties](#properties)), `createStopped()` and `.start()`, `.getPausedBy()`, and extra callback arguments (`new SuperTimeout(callback, delay, arg1, arg2)`). 1.0 silently ignored extra arguments.
## Developers
You may use or fork this repository under the terms stated in [LICENSE](./LICENSE) (Community Source-Available License: free for individuals, schools/non-profits, and organizations with fewer than 10 people; larger organizations require a separate license).
## History
__supertimeout.js__ has been created during the development of [THE SPEAKWORLDLANGUAGES WEB APP](https://speakworldlanguages.github.io/)
