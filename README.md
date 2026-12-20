# SuperTimeout-JS
Ever wished you could pause and resume all the timers in your app?

With this JavaScript library, you can replace selected `setTimeout`s and `setInterval`s with `SuperTimeout`s and `SuperIntervals`, then pause or resume those timers together.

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

Resume all active `SuperTimeout`s and `SuperIntervals` with `resumeAllSuperTimers()` (`unpauseAllSuperTimers()` is also available as an alias).

These functions only affect `SuperTimeout`s and `SuperIntervals`. Regular `setTimeout`s and `setInterval`s keep running.

To control a timer individually, save it in a variable:
```
const oneParticularTimer = new SuperTimeout(doSomething, 3000);
```
You can then call `.pause()`, `.resume()`, `.clear()`, or `.restart()` on it.
## Methods
Call `.pause()`, `.resume()`, `.clear()`, or `.restart()` on either timer type.
## Properties
`remainingTime` gives the timer's remaining time in milliseconds. It updates while the timer is running and stays fixed while it is paused. Example: `oneParticularTimer.remainingTime`.

These read-only properties are also available on both timer types:
* `status`: `"running"`, `"paused"`, `"cleared"`, or `"completed"`.
* `delay`: the delay in milliseconds, rounded up to a whole number.
* `isPaused`: `true` while the timer is paused.

`getActiveSuperTimerCount()` returns how many timers are currently running or paused.

The delay must be a number greater than `0` and no larger than `2147483647` (about 24.8 days). Any other value throws an error.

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
Either get `supertimeout.js` and include it in your HTML like,
```
<script src="/the/path/to/supertimeout.js">/*Pausable timeouts and intervals*/</script>
```
or use a CDN like,

https://cdn.jsdelivr.net/gh/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS@main/supertimeout.js
## Developers
You may use or fork this repository under the terms stated in [LICENSE](./LICENSE) (Community Source-Available License: free for individuals, schools/non-profits, and organizations with fewer than 10 people; larger organizations require a separate license).
## History
__supertimeout.js__ has been created during the development of [THE SPEAKWORLDLANGUAGES WEB APP](https://speakworldlanguages.github.io/)
