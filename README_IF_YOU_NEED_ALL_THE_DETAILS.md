# SuperTimeout-JS
Ever wished you could pause and resume all the timers in your app?

With this JavaScript library, you can replace selected `setTimeout`s and `setInterval`s with `SuperTimeout`s and `SuperIntervals`, then pause and resume those timers all at once, one at a time, or in [groups](#timer-groups). It is one file with no dependencies, about 23 KB before minifying, and it runs in browsers, in Web Workers, and in Node.

> **Version note:** This README describes version 2.0.0. If your code was written for 1.0, see [Upgrading from 1.0](#upgrading-from-10).

## What it pauses, and what it doesn't
It pauses only its own timers, not the whole page: CSS animations, audio and video, `requestAnimationFrame` loops, regular `setTimeout`s and `setInterval`s, and network requests keep running unless your code pauses them too.

To freeze the rest of an app too, pause its audio and video along with your super timers. You can pause CSS animations by setting their `animationPlayState` to `"paused"`. Wrapped as [pausables](#pausables), they follow `pauseAllSuperTimers()` and your groups. From 2.1.0, an optional [browser add-on](#the-browser-add-on) does all of this for you. If you use it, do not also change `animationPlayState` (see [CSS animations after a pause](#css-animations-after-a-pause)).

It cannot make timers fire sooner or more precisely than the browser or Node allows; see [Timer limits](#timer-limits).

## Contents
* [Quick start](#quick-start)
* [Demos](#demos)
* [Installation](#installation)
* [Guide](#guide): [timeouts and intervals](#timeouts-and-intervals), [pausing](#pausing-one-timer-and-pausing-all), [patterns that keep working under pause-all](#patterns-that-keep-working-under-pause-all), [timers that wait](#creating-a-timer-that-waits), [groups](#timer-groups), [pausables](#pausables)
* [The browser add-on](#the-browser-add-on), coming in 2.1.0: sounds, videos, animations, and [`FrameLoop`](#frameloop-experimental) for games
* [API reference](#api-reference), including [what throws an error](#what-throws-an-error)
* [Timing](#timing): [how `SuperInterval` keeps time](#how-superinterval-keeps-time), [timer limits](#timer-limits)
* [Things to watch for](#things-to-watch-for)
* [Browser and Node support](#browser-and-node-support)
* [TypeScript](#typescript)
* [Versioning](#versioning) and [Upgrading from 1.0](#upgrading-from-10)
* [License](#license)

## Quick start
```html
<script src="/the/path/to/supertimeout.js">/*Pausable timeouts and intervals*/</script>
```
```js
function showHint() { console.log("Try the blue door."); }
function updateClock() { /* draw the clock */ }

const hint = new SuperTimeout(showHint, 5000);      // like setTimeout(showHint, 5000)
const clock = new SuperInterval(updateClock, 1000); // like setInterval(updateClock, 1000)

pauseAllSuperTimers();   // for example when the menu opens: both timers stop
resumeAllSuperTimers();  // both go on with the time they had left
clock.clear();           // stops one timer, like clearInterval
```

## Demos
[See a demo of SuperTimeout, the pausable version of setTimeout](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/supertimeout_example.html) (See supertimeout_example.html)

[See a demo of SuperInterval, the pausable version of setInterval](https://topraksoyearthmantsuchimoto.github.io/SuperTimeout-JS/superinterval_example.html) (See superinterval_example.html)

## Installation
Get [`supertimeout.js`](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/v2.0.0/supertimeout.js) (version 2.0.0), host it with your own files, and include it in your HTML like,
```html
<script src="/the/path/to/supertimeout.js">/*Pausable timeouts and intervals*/</script>
```
Or load version 2.0.0 from the jsDelivr CDN:
```html
<script src="https://cdn.jsdelivr.net/gh/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS@v2.0.0/supertimeout.js"></script>
```
This link always gives you version 2.0.0. To move to a newer version, change the version number in the link.

If you host `supertimeout.js` yourself or ship it inside a project, include an unmodified copy of [LICENSE](./LICENSE), which also contains the copyright notice. Put it next to the file or among your project's third-party notices. This also applies when a build tool combines your scripts into one file.

Loading `supertimeout.js` more than once on the same page is safe, for example when a plugin brings its own copy. The first copy that loads is kept and the later ones do nothing, so `pauseAllSuperTimers()` still reaches every timer. If a later copy is a different version, a warning appears in the browser console naming both versions.

Do not load `@main` from a CDN. It follows the `main` branch, so your page would switch versions without warning. Older copies of this README suggested `@main`. If your page uses it, it already receives 2.0.0 or newer. See [Upgrading from 1.0](#upgrading-from-10), and switch to the 2.0.0 link above or to a copy you host yourself.

There is no npm package yet. Ways to load the library with `import` or `require` come with the package (see [Browser and Node support](#browser-and-node-support)).

For TypeScript and editor hints, see [TypeScript](#typescript).

## Guide

### Timeouts and intervals
Creating a `SuperTimeout` is much like creating a `setTimeout`. Just remember to use `new`:
```js
new SuperTimeout(doSomething, 2000);
```
`SuperInterval` works the same way as `setInterval`:
```js
new SuperInterval(doSomething, 2000);
```
To control a timer individually, save it in a variable:
```js
const oneParticularTimer = new SuperTimeout(doSomething, 3000);
```
You can then call `.pause()`, `.resume()`, `.clear()`, or `.restart()` on it (see the [API reference](#api-reference)).

As with `setTimeout` and `setInterval`, any extra arguments are passed to the callback each time it runs, including after `.restart()`:
```js
new SuperTimeout(showScore, 1000, player, 42); // later calls showScore(player, 42)
```
Inside the callback, `this` is the timer itself, so a regular `function` callback can call `this.restart()` or `this.clear()`. Native timers set `this` differently, and arrow functions keep the `this` of the code around them.

`pauseAllSuperTimers()` pauses every `SuperTimeout` and `SuperInterval` at once. End that global pause with `resumeAllSuperTimers()` (`unpauseAllSuperTimers()` is also available as an alias). Timers you paused one by one with `.pause()` stay paused; see [Pausing one timer and pausing all](#pausing-one-timer-and-pausing-all).

These functions only affect `SuperTimeout`s and `SuperIntervals`. Regular `setTimeout`s and `setInterval`s keep running.

### Pausing one timer and pausing all
A timer's own `.pause()` and the global `pauseAllSuperTimers()` are separate pauses. A timer runs only when neither holds it:
* `resumeAllSuperTimers()` ends the global pause but does not undo a timer's own `.pause()`.
* A timer's `.resume()` releases its own pause but does not end the global pause.
* The global pause lasts until `resumeAllSuperTimers()`. A timer created, started, or restarted during it starts paused, and runs once the global pause ends.

```js
const music = new SuperInterval(playNextNote, 500);
music.pause();            // the player paused the music
pauseAllSuperTimers();    // the game opens its menu
resumeAllSuperTimers();   // the menu closes: the music stays paused
music.resume();           // the player resumes it
```
If one timer must keep running while everything else is paused, say so explicitly:
```js
pauseAllSuperTimers();
countdown.resume({ ignoreGlobalPause: true }); // runs through this global pause only
```
This also releases the timer's own pause. The exception lasts until the current global pause ends, even if the timer is paused, resumed, or restarted in between; the next `pauseAllSuperTimers()` holds it again. Without a global pause, `resume({ ignoreGlobalPause: true })` is just `resume()`. Any other option, or a value other than `true` or `false`, throws an error, and the message points out a likely typo or a bare `true` passed instead of `{ ignoreGlobalPause: true }`.

To see what is holding a timer, call `.getPausedBy()`. It returns a frozen snapshot such as `{ self: false, global: true, groups: [] }`: `self` for the timer's own `.pause()`, `global` for the global pause, and `groups` for the names of the [groups](#timer-groups) holding it, in the order the timer joined them (an unnamed group shows as `null`). Each call returns a new snapshot, and changing it is not possible. Idle, completed, and cleared timers report nothing holding them.

### Patterns that keep working under pause-all
**A chain of steps.** One timeout can start the next:
```js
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
The whole chain follows `pauseAllSuperTimers()`. The step that is waiting stops, and a step created while the global pause is on starts paused, with its full delay. So the chain stops where it is and goes on after `resumeAllSuperTimers()`. A regular `setTimeout` anywhere in the chain would keep running.

**Repeating with `this.restart()`.** A timeout can start itself over from its own callback:
```js
const autosave = new SuperTimeout(function () {
  saveDraft();
  this.restart(); // wait another 30 seconds
}, 30000);
```
`.restart()` starts the timer over with its full delay, also from inside its callback, and the timer keeps following the global pause and its groups: restarted during a global pause, or while one of its groups is paused, it starts paused. Stop the repeat with `autosave.clear()`, or by not calling `this.restart()`. The next wait begins when `this.restart()` runs, so the time the callback takes adds to every gap. For a steady rate, use a `SuperInterval`, which keeps its own schedule (see [How `SuperInterval` keeps time](#how-superinterval-keeps-time)).

`.restart()` also brings a timer back into its groups, but a new timer made inside a callback joins no group by itself; see the end of [Timer groups](#timer-groups).

### Creating a timer that waits
A timer made with `new` starts at once. To set one up now and start it later, use `createStopped`, which takes the same arguments:
```js
const hintTimer = SuperTimeout.createStopped(showHint, 5000, "lesson 3");
// ...later, for example when the user taps Start:
hintTimer.start();
```
`SuperInterval.createStopped()` works the same way. Until `.start()` is called, the timer's `status` is `"idle"`, and `pauseAllSuperTimers()` and `resumeAllSuperTimers()` leave it alone. `.pause()` and `.resume()` do nothing to it either. `.restart()` also starts it, and `.clear()` cancels it. If it starts during a global pause, or while one of its groups is paused, it starts paused.

### Timer groups
A group pauses and resumes a set of timers without touching the others, for example the timers of one lesson or one screen:
```js
const lessonTimers = new SuperTimerGroup("lesson");
lessonTimers.add(new SuperTimeout(showHint, 5000));
lessonTimers.add(new SuperInterval(updateProgress, 1000));

lessonTimers.pause();   // only the lesson's timers stop
lessonTimers.resume();
```
A group's pause is one more separate pause, like a timer's own `.pause()` and the global pause. A timer runs only when nothing holds it, so `lessonTimers.resume()` does not run a timer that `pauseAllSuperTimers()` or its own `.pause()` still holds. `.resume({ ignoreGlobalPause: true })` does not escape a group's pause either.
* `.add(timer)` works on running timers too. Adding a timer to a paused group pauses it at once, and `.remove(timer)` releases that pause. A timer can belong to several groups.
* A completed or cleared timer leaves the group's count but stays linked to the group, and `.restart()` brings it back. A timer restarted while its group is paused starts paused. `.remove(timer)` removes the link, so `.restart()` no longer brings it back.
* An idle timer (made with `createStopped`) added to a paused group stays idle. If `.start()` is called while the group is still paused, the timer starts paused, with its full delay left.
* `.has(item)` and `.size` count only timers that are running or paused, plus [pausables](#pausables). So `.has(timer)` can be `false` for a completed or cleared timer while `.remove(timer)` returns `true`, because it still removes the link.
* `.add()` and `.remove()` return `true` if they changed what is in the group and `false` if not. `.pause()` and `.resume()` return `true` if they changed the group's pause. `.isPaused` tells whether the group is paused.
* The name is optional and read-only. Without one, or with `null`, the group's `name` is `null`; otherwise it must be a string. Names need not be unique: `.getPausedBy()` shows them for reading, and `group.has(timer)` tells exactly whether a timer is in that group.
* A group cannot contain another group, so `.add(group)` throws an error.

To cancel all of a group's timers at once, call `.clearTimers()`. It calls `.clear()` on each timer in the group that has not finished, including idle timers that were never started, and returns how many it cleared. It does not touch [pausables](#pausables), and a paused group stays paused.
```js
lessonTimers.clearTimers();                   // the timers stay in the group: .restart() brings one back
lessonTimers.clearTimers({ unlink: true });   // the timers also leave the group
```
`{ unlink: true }` reaches only the timers it clears. Timers that had already completed or been cleared stay in the group; use `.remove(timer)` for those. Any other option, or a value other than `true` or `false`, throws an error, and the message points out a likely typo such as `{ unLink: true }`.

A timer made inside a callback joins no group by itself, even when the timer that made it belongs to one. In a [chain of steps](#patterns-that-keep-working-under-pause-all), add each new step to the group:
```js
lessonTimers.add(new SuperTimeout(function () {
  showStep(1);
  lessonTimers.add(new SuperTimeout(showStep, 4000, 2)); // the next step joins the lesson too
}, 3000));
```
If the group is paused when the new step is added, the step pauses at once.

### Pausables
Things other than timers can pause along with them: any object with `pause()` and `resume()` methods, such as a game loop or a wrapper around a video. SuperTimeout calls those methods for you:
```js
const gameLoop = {
  running: true,
  pause() { this.running = false; },
  resume() { this.running = true; },
};
addSuperPausable(gameLoop);  // follows pauseAllSuperTimers() and resumeAllSuperTimers()
lessonTimers.add(gameLoop);  // also follows the lesson group's pause
```
* `addSuperPausable(item)` makes the object follow the global pause, and `removeSuperPausable(item)` stops that. `group.add(item)` and `group.remove(item)` do the same for a group. Each returns `true` if it changed something and `false` if not. An object stays registered until you remove it.
* The global pause holds only objects added with `addSuperPausable()`. An object that belongs only to groups follows only those groups.
* The object's `pause()` is called when the first pause holds it, and `resume()` only when the last one lets go, so it never gets two `pause()` calls in a row. Adding it with `addSuperPausable()` during a global pause, or with `group.add()` to a paused group, calls `pause()` at once, and removing it from the last pause that holds it calls `resume()`. What the two methods return is ignored.
* `addSuperPausable()` and `removeSuperPausable()` throw an error for timers, which already follow the global pause, and for groups.
* `getActiveSuperTimerCount()` does not count pausables, but a group's `.size` does.

If an object's `pause()` or `resume()` throws, SuperTimeout first records the change, then still pauses or resumes all the other timers and objects, and then throws that error. If several throw, it throws one `AggregateError` that holds them all. After a throw, SuperTimeout's own records are correct, but the object that threw may be left half paused or half resumed. A `.add()` or `addSuperPausable()` that throws has still added the object.

### Howler, GSAP, and Lottie
These libraries do not need an add-on to pause along with your timers. Each example makes one follow the global pause. To make it follow a group too, or instead, give the same object to `group.add()`. They were tested with Howler 2.2.4, GSAP 3.15.1, and `lottie-web` 5.13.0.

**GSAP.** `gsap.globalTimeline` holds everything that GSAP plays, `gsap.delayedCall()` included, and it already has `pause()` and `resume()`:
```js
addSuperPausable(gsap.globalTimeline);
```
An animation that you paused yourself stays paused, and one that you create during the pause waits. Callbacks added with `gsap.ticker.add()` keep running.

**Lottie** (`lottie-web`). Use its `freeze()` and `unfreeze()`:
```js
addSuperPausable({
  pause() { lottie.freeze(); },
  resume() { lottie.unfreeze(); },
});
```
Do not use `lottie.pause()` and `lottie.play()` for this: `lottie.play()` also starts the animations that you had stopped yourself.

**Howler.** Howler has no function that pauses every sound and later resumes only those, so keep track of what each `Howl` is playing:
```js
function howlPausable(howl) {
  const started = new Set(); // ids of the sounds that were started
  const held = new Set();    // ids of the sounds that wait for resume()
  let paused = false;
  function hold(id) {
    if (howl.playing(id)) {
      howl.pause(id);
      held.add(id);
    }
  }
  howl.on("play", (id) => { started.add(id); if (paused) hold(id); });
  howl.on("end", (id) => { if (!howl.playing(id)) started.delete(id); });
  howl.on("stop", (id) => { started.delete(id); held.delete(id); });
  return {
    pause() { paused = true; started.forEach(hold); },
    resume() { paused = false; held.forEach((id) => howl.play(id)); held.clear(); },
  };
}
```
Call it once for each `Howl`, before its first `play()`:
```js
const music = new Howl({ src: ["music.mp3"], loop: true });
addSuperPausable(howlPausable(music));
music.play();
```
* A sound that you start during the pause waits for the resume too. For sounds in a pause menu, use a separate `Howl` that you do not add.
* To turn a sound off during a pause, call `music.stop()`. After `music.pause()`, it would play again on resume.
* A pause ends a running `fade()`: Howler sets the sound to the volume that the fade was going to.
* Do not pause `Howler.ctx`, for example with an `AudioContextPausable`. Howler times the end of each sound with a normal `setTimeout`, so it would end sounds during the pause.

## The browser add-on
> **Coming in 2.1.0.** This section describes version 2.1.0, which is still in development, so the 2.0.0 files linked above do not include it. To try it now, take [`supertimeout.js`](./supertimeout.js) and [`supertimeout-extras.js`](./supertimeout-extras.js) from this repository. Both can still change.

`supertimeout.js` pauses timers. The optional `supertimeout-extras.js` pauses the rest of what moves and sounds on a page: audio, video, animations, Web Audio, and a game's frame loop.
```html
<script src="supertimeout.js"></script>
<script src="supertimeout-extras.js"></script>
```
```js
subscribeToSuperTimerGlobalPause(new SuperTimeoutExtras.AllMediaAndAnimationsPausable());

pauseAllSuperTimers();   // timers, sounds, videos, and animations stop
resumeAllSuperTimers();  // and go on where they were
```
`subscribeToSuperTimerGlobalPause()` is the new name of `addSuperPausable()`, and `unsubscribeFromSuperTimerGlobalPause()` of `removeSuperPausable()`. The old names keep working.

`supertimeout.js` 2.1.0 can also tell you whether the global pause is on, that is, between `pauseAllSuperTimers()` and `resumeAllSuperTimers()`. With `isSuperTimerGlobalPauseActive()`, a pause button needs no variable of its own. To keep its label right wherever the pause comes from, subscribe to the global pause:
```js
const button = document.querySelector("#pause");

button.addEventListener("click", () => {
  if (isSuperTimerGlobalPauseActive()) resumeAllSuperTimers();
  else pauseAllSuperTimers();
});

subscribeToSuperTimerGlobalPause({
  pause() { button.textContent = "Resume"; },
  resume() { button.textContent = "Pause"; },
});
```
It reports only the global pause. It stays `false` when you pause timers one by one or through a group, and `true` while a timer runs through the global pause with `ignoreGlobalPause`.

The add-on has one global, `SuperTimeoutExtras`, with four classes in it. It never replaces or changes the browser's own functions.

| Class | What it pauses |
|---|---|
| `AllMediaAndAnimationsPausable(options?)` | Everything it finds playing on the page when the pause begins: `<audio>` and `<video>` elements, CSS animations and transitions, `element.animate()` animations, and animations in inline `<svg>` elements. |
| `MediaPausable(element, options?)` | One audio or video element, in the page or not, such as `new Audio("music.mp3")`. |
| `AudioContextPausable(context, options?)` | One `AudioContext`, and with it all the Web Audio sound that it plays. |
| `FrameLoop(callback, options?)` | A [frame loop](#frameloop-experimental) for a game or an animation that you draw yourself. |

The first three are [pausables](#pausables): give them to `subscribeToSuperTimerGlobalPause()`, to a group, or to both. `FrameLoop` is a timer, so it follows the global pause by itself.
```js
const music = new Audio("music.mp3");
const sounds = new SuperTimerGroup("sounds");
sounds.add(new SuperTimeoutExtras.MediaPausable(music));

sounds.pause();   // only the sounds stop
sounds.resume();
```
If several of them hold the same item, it plays again only when the last one lets go.

### What it resumes, and what it leaves alone
The add-on resumes only what it paused itself, and only if nothing else changed it meanwhile:
* Something that was already stopped when the pause began stays stopped.
* If your code or the user plays, reloads, or replaces a sound during the pause, or finishes or cancels an animation, the add-on lets go of it and leaves it as it is.
* What starts during a pause is left alone and keeps playing. Timers are different: they start paused. To pause a new sound at once, call its `play()` first, and then add a `MediaPausable` for it to a paused group.
* Audio, video, or an `<svg>` taken out of the page during the pause is not resumed by `AllMediaAndAnimationsPausable`. A `MediaPausable` still resumes its element.
* If an element is taken out of the page during the pause, its `element.animate()` animations are still resumed, so code that waits for them to finish can continue. The browser itself cancels the element's CSS animations and transitions.
* It cannot notice every change. If your code moves an animation to another time or changes its speed during a pause, or calls `setCurrentTime()` on an `<svg>`, the add-on still resumes it.

It does not find audio made with `new Audio()` that is not in the page, an `AudioContext`, or anything inside an `<iframe>` or a shadow root. Hand those audio elements and contexts to the other two classes. It cannot pause animated images such as GIFs, because browsers offer no way to. It leaves speech (`speechSynthesis`) alone, because on Android pausing speech ends it.

**Turning music off during a pause.** The music is already paused then, so calling `music.pause()` changes nothing that the add-on could notice, and it would play the music again on resume. Mute it instead, or pause it again after the resume:
```js
music.muted = true;      // the music goes on silently

resumeAllSuperTimers();  // or:
music.pause();           // right after the resume
```
The same goes for an animation or an `AudioContext` that your code pauses while the add-on already holds it.

If a pause begins right after your own `music.play()`, the browser may reject the promise that `play()` returned with an `AbortError`. That is how browsers report an interrupted start, so catch it: `music.play().catch(() => {})`.

### When the browser refuses to resume
Browsers can refuse to play sound until the user has tapped or clicked the page. The add-on never throws for that. The item stays paused, and your `onResumeRefused` function is told, so you can ask for a tap:
```js
const theme = new SuperTimeoutExtras.MediaPausable(music, {
  onResumeRefused({ item }) {
    tapToContinue.hidden = false; // your own button
    tapToContinue.onclick = () => {
      tapToContinue.hidden = true;
      item.play();
    };
  },
});
```
The function gets one object with three properties:

| Property | Value |
|---|---|
| `item` | The element, animation, or `AudioContext` that did not resume. |
| `kind` | `"media"`, `"animation"`, or `"audio-context"`. |
| `error` | The browser's error, for example one whose `name` is `"NotAllowedError"`. |

All three pausables take this option. Without it, a refusal is silent. A resume that is only waiting is not a refusal, for example while more of a video loads. An `AudioContext` that needs a tap usually waits too, without telling anyone, so call its `resume()` when the user taps. If several pausables held the item during the pause, each of them is told, even one that let go earlier. The add-on lets go of the item, so a later resume does not try again.

### CSS animations after a pause
The add-on pauses CSS animations with the browser's `Animation` objects. Once that has happened to an animation, browsers no longer let `animation-play-state` control it. So choose one way for each animation: the add-on (or `Animation.pause()` and `.play()`), or `animation-play-state`. If your CSS changes an animation to `paused` during a pause, the add-on notices and leaves it paused.

### `FrameLoop` (experimental)
> **Experimental:** the names and behavior of `FrameLoop` may change in a minor release such as 2.2, although other changes like that wait for a new major version.

`FrameLoop` calls your function on every frame that the browser draws, like `requestAnimationFrame`, but it is a super timer: it stops and goes on with all the others, and its times leave out every pause.
```js
const game = new SuperTimeoutExtras.FrameLoop(function (frame) {
  player.x += player.speed * frame.delta; // speed in pixels per millisecond
  draw();
});

pauseAllSuperTimers();   // the game stands still
resumeAllSuperTimers();  // and goes on without a jump
```
Your function gets a `frame` object, and `this` is the loop:

| Property | Value |
|---|---|
| `frame.delta` | Milliseconds since the last frame, without any paused time. `0` on the first frame, and never more than `maxDelta`. |
| `frame.runTime` | The sum of all the deltas since the loop started, in milliseconds. |

A loop has the methods of [the other timers](#timer-methods) (`.start()`, `.pause()`, `.resume()`, `.restart()`, `.clear()`, and `.getPausedBy()`), `status`, and `isPaused`, and it can join [groups](#timer-groups). `SuperTimeoutExtras.FrameLoop.createStopped(callback, options?)` makes one that waits for `.start()`. It has no `delay` and no `remainingTime`. `.restart()` sets both times back to `0`.

* **`maxDelta`** is the longest step a frame may report: `new SuperTimeoutExtras.FrameLoop(update, { maxDelta: 50 })`. It is 100 ms unless you change it. Without a limit, the first frame after a slow moment or a hidden tab could move a player through a wall. When the limit cuts a frame short, `frame.runTime` falls behind real time. For true times, use `{ maxDelta: Infinity }`.
* **Hidden tabs:** browsers stop drawing a hidden tab. Chrome and Edge then stop the loop's calls, while Firefox still makes one now and then. If the game must stand still, pause it when the tab is hidden.
* **At most one frame is requested at a time**, not counting the call that is running. If your function throws, only that call stops, and what it had already changed stays changed. The error is reported like any uncaught error, and the loop goes on, so a function that throws on every frame reports an error on every frame.

**Steady physics.** `frame.delta` differs from frame to frame, which can make physics unstable, and `maxDelta` alone does not fix that. Move the physics in equal steps instead:
```js
const STEP = 1000 / 60; // milliseconds
let waiting = 0;

const physics = new SuperTimeoutExtras.FrameLoop(function (frame) {
  waiting += frame.delta;
  while (waiting >= STEP) {
    updatePhysics(STEP);
    waiting -= STEP;
  }
  draw();
});
```

### In a Web Worker
`FrameLoop` also works in a dedicated Web Worker, where a game can draw on an `OffscreenCanvas` without waiting for the page. The other three classes need a page and throw an error in a worker.

A worker has its own copy of the library, so the page's `pauseAllSuperTimers()` does not reach it. Let the page tell the worker. In `worker.js`:
```js
importScripts("supertimeout.js", "supertimeout-extras.js");

let context;
const loop = SuperTimeoutExtras.FrameLoop.createStopped(function (frame) {
  context.clearRect(0, 0, 300, 150);
  context.fillRect((frame.runTime / 10) % 300, 60, 30, 30);
});

onmessage = function ({ data }) {
  if (data === "pause") {
    pauseAllSuperTimers();
  } else if (data === "resume") {
    resumeAllSuperTimers();
  } else {
    context = data.canvas.getContext("2d");
    loop.start();
  }
};
```
On the page:
```js
const worker = new Worker("worker.js");
const canvas = document.querySelector("canvas").transferControlToOffscreen();
worker.postMessage({ canvas }, [canvas]);

subscribeToSuperTimerGlobalPause({
  pause() { worker.postMessage("pause"); },
  resume() { worker.postMessage("resume"); },
});
```
Shared workers and service workers have no frames, so creating a `FrameLoop` there throws an error that says so. The same happens in Chrome and Edge in a worker that another worker started.

### When the add-on throws an error
Loading `supertimeout-extras.js` never throws, even where there is no page. Using it does when:
* `MediaPausable` gets something that is not an audio or video element, or `AudioContextPausable` something that is not an `AudioContext`. An `OfflineAudioContext` is refused too.
* `FrameLoop` gets a callback that is not a function, or a `maxDelta` that is not a number greater than `0`.
* Options are not an object, contain an unknown name (the message points out a likely typo), or have a wrong value, including `undefined`.
* The first three classes are created where there is no page.
* A `FrameLoop` is created where the browser has no working `requestAnimationFrame()`, or without a `supertimeout.js` that fits it. Use the same version of both files.
* A `FrameLoop` is given to `subscribeToSuperTimerGlobalPause()`, because it already follows the global pause.

### Where the add-on runs
It is made for the same browsers as `supertimeout.js` (see [Browser and Node support](#browser-and-node-support)), judging by documented feature support. Its checks passed in current versions of Chrome, Edge, and Firefox, and on real older devices: Chrome 109 and Firefox 115 ESR on Windows 7, and Chrome 106 on Android 6. Chrome 96, Samsung Internet 17, and Edge 109 have not been run. A frame loop in a worker needs Chrome 69, Firefox 99, or Safari 16.4, and drawing on an `OffscreenCanvas` needs Chrome 69, Firefox 105, or Safari 16.4.

## API reference
All of these are globals once `supertimeout.js` has loaded. [`supertimeout.d.ts`](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/v2.0.0/supertimeout.d.ts) describes the same API for TypeScript, and the [source code](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/v2.0.0/supertimeout.js) is one file.

### Global functions and classes
| Name | What it does | Returns |
|---|---|---|
| `SuperTimeout` | A class: calls a callback once, after a delay. | |
| `SuperInterval` | A class: calls a callback again and again, once per delay. | |
| `SuperTimerGroup` | A class: a set of timers and pausables that pause and resume together. | |
| `pauseAllSuperTimers()` | Starts the global pause, which holds every timer and every pausable added with `addSuperPausable()`. | nothing |
| `resumeAllSuperTimers()` | Ends the global pause. Timers held by their own `.pause()` or by a group stay paused. | nothing |
| `unpauseAllSuperTimers()` | Another name for `resumeAllSuperTimers()`. | nothing |
| `getActiveSuperTimerCount()` | Counts the timers that are running or paused. Idle timers and pausables are not counted. | a number |
| `addSuperPausable(item)` | Lets the global pause hold a [pausable](#pausables). | `true` if it was not added yet |
| `removeSuperPausable(item)` | Stops the global pause from holding it. | `true` if it had been added |

### Creating timers
| Call | Gives |
|---|---|
| `new SuperTimeout(callback, delay, ...args)` | A timeout that starts at once. |
| `new SuperInterval(callback, delay, ...args)` | An interval that starts at once. |
| `SuperTimeout.createStopped(callback, delay, ...args)` | A timeout in the `"idle"` status that waits for `.start()`. |
| `SuperInterval.createStopped(callback, delay, ...args)` | An interval in the `"idle"` status that waits for `.start()`. |

`callback` must be a function. `delay` is in milliseconds. The delay must be a number greater than `0` and no larger than `2147483647` (about 24.8 days); any other value throws an error. Unlike native `setTimeout`, a delay of `0` is not allowed. A delay with a fraction is rounded up to a whole number. `args` are passed to the callback on every call. A timer that starts during a global pause, or while one of its groups is paused, starts paused.

### Timer methods
Call these on either timer type.

| Method | What it does | Returns |
|---|---|---|
| `.start()` | Starts an idle timer (one made with `createStopped`). Does nothing to any other timer. | `true` if it started the timer |
| `.pause()` | Adds the timer's own pause. | `true` if the call added it |
| `.resume(options?)` | Releases the timer's own pause. With `{ ignoreGlobalPause: true }`, also lets the timer run through the current global pause. | `true` if the call changed something |
| `.restart()` | Starts the timer over with its full delay, from any status. Releases the timer's own pause. | nothing |
| `.clear()` | Stops the timer. `.restart()` runs it again. | nothing |
| `.getPausedBy()` | Says what is holding the timer paused (see [Pausing one timer and pausing all](#pausing-one-timer-and-pausing-all)). | a frozen `{ self, global, groups }` snapshot |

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

### Timer properties
These are read-only, on both timer types.

| Property | Value |
|---|---|
| `remainingTime` | Milliseconds until the timer fires next, as a whole number, rounded up. |
| `status` | `"idle"` (made with `createStopped` and not started yet), `"running"`, `"paused"`, `"cleared"`, or `"completed"`. |
| `delay` | The delay in milliseconds, rounded up to a whole number. |
| `isPaused` | `true` while the timer is paused. |

`remainingTime` updates while the timer is running and stays fixed while it is paused. It equals the delay while the timer is idle, and is `0` once the timer has completed or been cleared. Example: `oneParticularTimer.remainingTime`. A paused timer whose remaining time is `0` is due: after `.resume()` it fires as soon as a `setTimeout` with a delay of `0` would. For intervals, see also [How `SuperInterval` keeps time](#how-superinterval-keeps-time).

A `SuperInterval` never reaches `"completed"`; it runs until it is cleared.

### `SuperTimerGroup`
| Member | What it does | Returns |
|---|---|---|
| `new SuperTimerGroup(name?)` | Creates a group. The name is a string, or `null` or left out for an unnamed group. | |
| `.add(item)` | Links a timer or adds a pausable. A timer stays linked through completing and clearing, so `.restart()` brings it back. | `true` for a new link, or a pausable not added yet |
| `.remove(item)` | Removes a timer's link or a pausable. Also works on a completed or cleared timer, for which `.has()` is `false`. | `true` if the timer was linked or the pausable added |
| `.has(item)` | Tells whether a running or paused timer, or a pausable, is in this group. | `true` or `false` |
| `.pause()` | Pauses the group. | `true` if the call paused it |
| `.resume()` | Resumes the group. | `true` if the call resumed it |
| `.clearTimers(options?)` | Clears the group's running, paused, and idle timers. With `{ unlink: true }`, also removes their links. | how many timers it cleared |
| `.name` | Read-only. | the name, or `null` |
| `.isPaused` | Read-only. | `true` while the group is paused |
| `.size` | Read-only. Counts running or paused timers, plus pausables. | a number |

See [Timer groups](#timer-groups) for the rules in full.

### Pausable objects
A pausable is any object with `pause()` and `resume()` methods. Add it to the global pause with `addSuperPausable()` and to a group with `group.add()`. See [Pausables](#pausables) for when its methods are called.

### What throws an error
SuperTimeout throws an `Error` when:
* a timer is created with a callback that is not a function, or with a delay that is not a number greater than `0` and no larger than `2147483647`;
* `.resume(options)` or `.clearTimers(options)` gets something other than an options object, an unknown option, or an option value other than `true` or `false`, including `undefined`. The message points out a likely typo, or a bare `true` passed instead of an object;
* `new SuperTimerGroup(name)` gets a name that is not a string or `null` (leaving the name out is fine);
* `group.add(item)` gets a group, or anything that is not a timer or an object with `pause()` and `resume()` methods;
* `addSuperPausable(item)` or `removeSuperPausable(item)` gets a timer or a group, or `addSuperPausable(item)` gets an object without `pause()` and `resume()` methods.

When a [pausable](#pausables)'s own `pause()` or `resume()` throws, the call that made it pause or resume throws that error afterwards, or one `AggregateError` if several threw. Those calls are `pauseAllSuperTimers()`, `resumeAllSuperTimers()`, `group.pause()`, `group.resume()`, `group.add()`, `group.remove()`, `addSuperPausable()`, and `removeSuperPausable()`.

When a timer's callback throws, SuperTimeout does not catch the error, just as native timers do not. A `SuperTimeout` is then completed. A `SuperInterval` keeps ticking: the error stops only that tick, like the native `setInterval`.

## Timing

### How `SuperInterval` keeps time
`SuperInterval` keeps its own schedule instead of using `setInterval`, so it behaves the same in every browser and in Node. Each tick is due one `delay` after the previous tick was due:
* A tick that runs late makes up for it: the next tick comes that much sooner, so the interval keeps its rate. It makes up for at most 50 ms (or half the delay, if that is smaller).
* Lateness beyond that, for example after a slow callback or while the page is busy, pushes the later ticks back. Missed ticks are never fired in a burst.
* So the wait after a late tick can be up to 50 ms shorter than `delay`, or half of it for delays up to 100 ms. On a busy page, the ticks of a short interval can come unevenly.

The 50 ms limit is fixed: there is no setting to change it.

`remainingTime` tells when the next tick is due, so inside a tick that ran 10 ms late it reads `delay - 10`, and pausing there keeps that time. It never reads more than `delay`. A tick can also run a millisecond or so early. The wait after it is then that much longer than `delay`, but `remainingTime` reads `delay` until the extra time has passed, and pausing before that leaves the extra out.

Browsers can still hold timers back, for example in background tabs or while the device sleeps. For a clock or a countdown that must show the real time that has passed, work it out from `performance.now()` or `Date.now()` on each tick instead of counting ticks.

### The clock, background tabs, and sleep
Remaining time is measured with `performance.now()`, or `Date.now()` where `performance.now()` is not available. With `performance.now()`, changing the computer's clock does not change the remaining time. In background tabs and while the device sleeps, timers behave the way the browser or Node makes them behave. SuperTimeout cannot make them fire on time there (see [Timer limits](#timer-limits)).

### Timer limits
Both timer types run on the browser's or Node's own `setTimeout`, so they can never fire sooner or more precisely than it allows:
* **Short delays have a minimum.** Once timers have been set from inside timer callbacks a few times in a row, browsers wait at least about 4 ms, even for a shorter delay (on Windows, sometimes closer to 16 ms). Every `SuperInterval` tick is set from inside the previous one, so an interval with a delay under 4 ms ticks about every 4 ms at most. Node has no such rule, but waits at least 1 ms.
* **Timers run a little late.** On Windows, timers in Chrome, Edge, and Node often run up to about 16 ms late. With a delay of 32 ms or more, `SuperInterval` catches up lateness this small, so it does not add up over many ticks. With a shorter delay, a tick that late can be more than half the delay late, and the part beyond that pushes the later ticks back (see the rule above).
* **Hidden tabs slow timers down.** While a tab is hidden, browsers run its timers about once a second at most. After a while hidden, Chrome and Edge can slow repeating timers, including the native `setInterval` and every `SuperInterval`, to once a minute. Mobile browsers may stop a background tab completely. A `SuperTimeout` then fires late. A `SuperInterval` normally ticks about as often there as the native `setInterval`, except with a delay above a second that is not a whole number of seconds: with 1500 ms, it ticks about every 2 seconds. The missed ticks are not fired when the tab is shown again.
* **Only one callback runs at a time.** A page or a worker runs one piece of JavaScript at a time, so a slow callback, or any other long task, delays every timer that falls due meanwhile.

While a timer is overdue, its `remainingTime` reads `0` until the callback runs.

### Testing with fake timers
Node's fake timers (`mock.timers` in `node:test`) do not fake `performance.now()`, which SuperTimeout measures time with. Without it, a `SuperInterval` ticks more and more slowly in the test, and `remainingTime` does not count down. So fake it too, before you create any timer:
```js
t.mock.timers.enable();
t.mock.method(performance, "now", () => Date.now());
```
`t` is the argument that `node:test` gives to your test function. If you pass a list of `apis` to `enable()`, include `"Date"` in it.

Then advance the clock one period at a time. Those fake timers run everything due within one `tick()` at that tick's end time, so to `SuperInterval` a single `tick(1000)` looks like one very late tick. With a 100 ms interval it gives 1 callback, where the native `setInterval` gives 10.

## Things to watch for
One difference to remember when clearing timers:
* Calling `clearTimeout(undefined)` or `clearInterval(undefined)` is allowed.
* Calling `.clear()` on an undefined variable throws an error.

If a timer variable might not hold a timer yet, for example when a Stop button can be pressed before the timer starts, use optional chaining (`?.`):
```js
let oneParticularTimer; // not started yet

oneParticularTimer?.clear(); // does nothing instead of throwing
```
`?.` calls the method only if the value on its left is not `undefined` or `null`. Otherwise it skips the call and nothing happens. It works the same way with `.pause()`, `.resume()`, and `.restart()`.

`?.` cannot help with a variable that was never declared (no `let`, `const`, or `var` anywhere); that still throws a `ReferenceError`. Browsers released before 2020 (before Chrome 80 or Firefox 74) do not understand `?.`. For those, write `if (oneParticularTimer) { oneParticularTimer.clear(); }` instead.

## Browser and Node support
SuperTimeout-JS uses no `window`, `document`, or other page-only features, so it runs in a page, in a Web Worker, and in Node.

**Browsers:**
* Chromium-based browsers with the engine of Chrome 96 or newer. That includes Samsung Internet 17 and Chrome 106 on Android 6, and Chrome 109 and Edge 109 on Windows 7.
* Firefox 115 or newer, the last version for Windows 7.
* Safari 14.1 or newer, judging by documented feature support. No version of Safari has been tested.
* Not Internet Explorer, in any version.

These minimum versions come from documented feature support (MDN's compatibility data). The newest features the file uses are `#` private fields (Chrome 74, Firefox 90, Safari 14.1), `AggregateError` (Chrome 85, Firefox 79, Safari 14), and `globalThis` (Chrome 71, Firefox 65, Safari 12.1). Test runs use current versions of Chrome, Edge, and Firefox, in a page and in a Web Worker. Before the 2.0.0 release, the same checks also passed on real devices: Chrome 109 and Firefox 115 ESR on Windows 7, and Chrome 106 on Android 6. Chrome 96, Samsung Internet 17, and Edge 109 have not been run.

**Node:** tested on Node 22, 24, and 26; older versions are not tested. By documented feature support, the file loads on Node 12 or newer, but `AggregateError`, which it uses when several pausables throw, came in Node 15. Below Node 16 it measures time with `Date.now()` instead of `performance.now()`. There is no npm package yet: ways to load the library with `import` or `require` come with the package.

## TypeScript
[`supertimeout.d.ts`](https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/v2.0.0/supertimeout.d.ts) (version 2.0.0) describes the whole API for TypeScript 4.9 or newer (checked with 4.9.5 and 7.1.2). It changes nothing at runtime. Put it next to your copy of `supertimeout.js`, in the same version, and point to it with a relative path, or list it under `files` or `include` in `tsconfig.json`:
```ts
/// <reference path="./supertimeout.d.ts" />
```
The same comment works in a JavaScript file with `// @ts-check` at the top. For the [browser add-on](#the-browser-add-on), which is coming in 2.1.0, take [`supertimeout-extras.d.ts`](./supertimeout-extras.d.ts) and the newer [`supertimeout.d.ts`](./supertimeout.d.ts) from this repository, and point to `supertimeout-extras.d.ts` instead. It includes the other file.

The types catch callback arguments that do not match the extra arguments, misspelled options such as `{ ignoreGlobalPuase: true }`, statuses that do not exist such as `"complete"`, a group added to a group, and a timer or a group passed to `addSuperPausable()` or `removeSuperPausable()`, also when the value's type only says it might be one. In a callback, `this` is typed as the timer. They also name the shapes the API uses: `SuperTimer` (either kind of timer), `SuperTimerStatus`, `SuperPausable`, `SuperTimerPausedBy`, `SuperTimerResumeOptions`, and `SuperTimerGroupClearOptions`. `SuperTimer` is a type only, with no global behind it, so use `instanceof SuperTimeout` or `instanceof SuperInterval`.

What they cannot do:
* Check the delay range. That happens when the timer is created.
* Reject `{ ignoreGlobalPause: undefined }` or `{ unlink: undefined }`, unless your project turns on `exactOptionalPropertyTypes`, but the library throws on them. Leave the option out instead.
* Type the classes on `globalThis`: write `SuperTimeout`, not `globalThis.SuperTimeout` or `window.SuperTimeout`. The functions, such as `globalThis.pauseAllSuperTimers()`, are typed there.
* Describe `import`: they cover the `<script>` version, and types for `import` come with the package.

## Versioning
Releases follow [semantic versioning](https://semver.org/): a version that can break existing code gets a new major number, new features a new minor number, and fixes a new patch number. [CHANGELOG.md](./CHANGELOG.md) lists what changed in each version.

The version is in the comment at the top of `supertimeout.js`. If it ends in `-dev`, that copy is still in development, and anything new in it can change.

## Upgrading from 1.0
Version 2.0.0 fixes several timing bugs (see [CHANGELOG.md](./CHANGELOG.md)) and changes some of the API. The license has also changed since 1.0; see [License](#license). If your code was written for 1.0, check these:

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

New in 2.0: `resumeAllSuperTimers()`, `getActiveSuperTimerCount()`, the `status` property (see [Timer properties](#timer-properties)), `createStopped()` and `.start()`, `.getPausedBy()`, [timer groups](#timer-groups) and [pausables](#pausables) (`SuperTimerGroup`, `addSuperPausable()`, `removeSuperPausable()`), extra callback arguments (`new SuperTimeout(callback, delay, arg1, arg2)`), and [TypeScript types](#typescript). 1.0 silently ignored extra arguments.

## License
SuperTimeout-JS is source-available, not open source. Under the Community Source-Available License, it is free for individuals, for schools and non-profits, and for organizations with fewer than 10 people, commercial use included. Larger organizations need a separate license. You may use or fork this repository under the terms stated in [LICENSE](./LICENSE).

## History
__supertimeout.js__ has been created during the development of THE SPEAKWORLDLANGUAGES WEB APP.
