"use strict";

// Runs supertimeout-extras.js with hand-written stand-ins for browser objects. The order and timing
// of their events and promises copy what Chrome 159, Edge 159, and Firefox 162 were measured to do.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// package.test.js runs this file a second time on the code of the .mjs files.
const coreSource = fs.readFileSync(process.env.SUPERTIMEOUT_CORE || path.join(__dirname, "..", "supertimeout.js"), "utf8");
const extrasSource = fs.readFileSync(process.env.SUPERTIMEOUT_EXTRAS || path.join(__dirname, "..", "supertimeout-extras.js"), "utf8");

const settle = () => new Promise((resolve) => setImmediate(resolve));
const refusal = (name) => Object.assign(new Error(name), { name });

class FakeTarget {
  listeners = [];
  events = []; // sent, but not delivered yet
  addEventListener(type, fn) {
    this.listeners.push([type, fn]);
  }
  removeEventListener(type, fn) {
    this.listeners = this.listeners.filter(([t, f]) => t !== type || f !== fn);
  }
  send(type) {
    this.events.push(type);
  }
  deliver() {
    while (this.events.length > 0) {
      const type = this.events.shift();
      for (const [t, fn] of [...this.listeners]) {
        if (t === type) {
          fn({ type });
        }
      }
    }
  }
}

class FakeMedia extends FakeTarget {
  paused = true;
  ended = false;
  error = null;
  src = "song.mp3";
  srcObject = null;
  readyState = 4;
  isConnected = true;
  calls = [];
  answer = "plays"; // or an error name to refuse with, "throws", or "waits"
  #rejectPlay = null;

  constructor(playing = false) {
    super();
    this.paused = !playing;
  }
  play() {
    this.calls.push("play");
    if (this.answer === "throws") {
      throw refusal("InvalidStateError");
    }
    if (this.answer !== "plays" && this.answer !== "waits") {
      return Promise.reject(refusal(this.answer)); // a refused play() leaves paused true
    }
    this.paused = false;
    this.send("play");
    return new Promise((resolve, reject) => {
      this.#rejectPlay = reject;
      if (this.answer === "plays") {
        resolve();
      }
    });
  }
  pause() {
    this.calls.push("pause");
    if (!this.paused) {
      this.paused = true;
      this.send("pause");
      if (this.#rejectPlay) {
        this.#rejectPlay(refusal("AbortError"));
      }
    }
  }
  load(src = this.src) {
    this.src = src;
    this.events = []; // the browser drops events it had not delivered
    this.readyState = 0;
    this.paused = true;
    this.send("emptied");
    this.send("loadstart");
  }
}

class FakeAnimation extends FakeTarget {
  playState = "running";
  calls = [];
  constructor(css) {
    super();
    if (css) {
      this.animationName = css.name;
      this.effect = { target: css.element, pseudoElement: css.pseudoElement || null };
    }
  }
  pause() {
    this.calls.push("pause");
    this.playState = "paused";
  }
  play() {
    this.calls.push("play");
    if (this.playError) {
      throw this.playError;
    }
    this.playState = "running";
  }
  finish() {
    this.playState = "finished";
    this.send("finish");
  }
  cancel() {
    this.playState = "idle";
    this.send("cancel");
  }
}

// A nested <svg> has its own clock in Chrome, and its parent's in Firefox.
class FakeSvg {
  isConnected = true;
  calls = [];
  #clock;
  constructor(sharedWith) {
    this.#clock = sharedWith ? sharedWith.#clock : { paused: false };
  }
  animationsPaused() {
    return this.#clock.paused;
  }
  pauseAnimations() {
    this.calls.push("pause");
    this.#clock.paused = true;
  }
  unpauseAnimations() {
    this.calls.push("unpause");
    this.#clock.paused = false;
  }
}

// Chrome's state reads "suspended" right after suspend(); Firefox's only when it has taken effect.
class FakeAudioContext extends FakeTarget {
  state = "running";
  calls = [];
  #firefox;
  #steps = [];
  constructor(browser = "chrome") {
    super();
    this.#firefox = browser === "firefox";
  }
  #ask(name, state) {
    this.calls.push(name);
    if (this.state === "closed") {
      return Promise.reject(refusal("InvalidStateError"));
    }
    return new Promise((resolve, reject) => this.#steps.push({ state, resolve, reject }));
  }
  suspend() {
    const result = this.#ask("suspend", "suspended");
    if (!this.#firefox && this.state !== "closed") {
      this.state = "suspended";
    }
    return result;
  }
  resume() {
    return this.#ask("resume", "running");
  }
  close() {
    this.state = "closed";
    this.send("statechange");
  }
  // Lets a pending request take effect, normally the oldest: the promise settles first, the event
  // comes later. Real browsers can let an older resume() take effect after a newer suspend().
  async step(error, index = 0) {
    const [{ state, resolve, reject }] = this.#steps.splice(index, 1);
    if (error) {
      reject(error);
    } else {
      this.state = state;
      resolve();
      this.send("statechange");
    }
    await settle();
  }
  async finishSteps() {
    while (this.#steps.length > 0) {
      await this.step();
      this.deliver();
    }
  }
}

function loadPage({ media = [], svgs = [], animations = [], core = true } = {}) {
  const page = { media, svgs, animations };
  const warnings = [];
  const uncaught = [];
  const clock = { now: 0 };
  const ctx = {
    performance: { now: () => clock.now },
    console: { warn: (message) => warnings.push(message) },
    clearTimeout,
    setTimeout: (fn, ms) => setTimeout(() => {
      try {
        fn();
      } catch (error) {
        uncaught.push(error);
      }
    }, ms),
    getComputedStyle: (element, pseudoElement) => (pseudoElement ? element.pseudoStyle : element.style),
    document: {
      querySelectorAll: (selector) => ({ "audio, video": page.media, svg: page.svgs })[selector],
      getAnimations: () => page.animations,
    },
  };
  vm.createContext(ctx);
  if (core) {
    vm.runInContext(coreSource, ctx);
  }
  vm.runInContext(extrasSource, ctx);
  return { ctx, page, clock, warnings, uncaught, ...ctx.SuperTimeoutExtras };
}

const cssElement = (names, states) => ({ style: { animationName: names, animationPlayState: states } });

test("the add-on adds one frozen global, and loads where there is no page", () => {
  const { ctx } = loadPage({ core: false });
  assert.deepEqual(Object.keys(ctx.SuperTimeoutExtras), ["AllMediaAndAnimationsPausable", "MediaPausable", "AudioContextPausable", "FrameLoop"]);
  assert.ok(Object.isFrozen(ctx.SuperTimeoutExtras));

  const empty = vm.createContext({});
  const before = Object.keys(empty);
  vm.runInContext(extrasSource, empty);
  assert.deepEqual(Object.keys(empty).filter((key) => !before.includes(key)), ["SuperTimeoutExtras"]);
  const { AllMediaAndAnimationsPausable, MediaPausable, AudioContextPausable } = empty.SuperTimeoutExtras;
  assert.throws(() => new AllMediaAndAnimationsPausable(), /AllMediaAndAnimationsPausable works only on a web page/);
  assert.throws(() => new MediaPausable(new FakeMedia()), /MediaPausable works only on a web page/);
  assert.throws(() => new AudioContextPausable(new FakeAudioContext()), /AudioContextPausable works only on a web page/);
});

test("loading the add-on twice keeps the first copy, and warns only if the versions differ", () => {
  const { ctx, warnings } = loadPage();
  const first = ctx.SuperTimeoutExtras;
  vm.runInContext(extrasSource, ctx);
  assert.equal(ctx.SuperTimeoutExtras, first);
  assert.equal(warnings.length, 0);

  const other = extrasSource.replace(/const VERSION = "[^"]*";/, 'const VERSION = "9.9.9";');
  assert.notEqual(other, extrasSource);
  vm.runInContext(other, ctx);
  assert.equal(ctx.SuperTimeoutExtras, first);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /SuperTimeoutExtras 9\.9\.9 was loaded after .*; keeping /);
  vm.runInContext(other.replace("console.warn", "undefined"), vm.createContext({})); // no console at all
});

test("the add-on and the core have the same version", () => {
  const version = (source) => source.match(/const VERSION = "([^"]*)";/)[1];
  assert.equal(version(extrasSource), version(coreSource));
  const names = {
    "supertimeout.js": "SuperTimeout-JS",
    "supertimeout-extras.js": "SuperTimeoutExtras",
    "supertimeout.d.ts": "Type definitions for SuperTimeout-JS",
    "supertimeout-extras.d.ts": "Type definitions for SuperTimeoutExtras",
  };
  for (const file of Object.keys(names)) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");
    assert.ok(source.startsWith("/*!\n * " + names[file] + " " + version(coreSource) + "\n * Copyright © "), file);
  }
});

test("the constructors check what they are given", () => {
  const { AllMediaAndAnimationsPausable, MediaPausable, AudioContextPausable } = loadPage();
  for (const bad of [undefined, null, "audio", {}, new FakeAnimation(), new FakeAudioContext(), [new FakeMedia()]]) {
    assert.throws(() => new MediaPausable(bad), /MediaPausable needs an <audio> or <video> element/);
  }
  const offline = { state: "suspended", suspend() {}, resume() {}, startRendering() {}, addEventListener() {} };
  for (const bad of [undefined, null, {}, new FakeMedia(), offline]) {
    assert.throws(() => new AudioContextPausable(bad), /AudioContextPausable needs an AudioContext/);
  }

  for (const make of [
    (options) => new AllMediaAndAnimationsPausable(options),
    (options) => new MediaPausable(new FakeMedia(), options),
    (options) => new AudioContextPausable(new FakeAudioContext(), options),
  ]) {
    make();
    make({});
    make({ onResumeRefused() {} });
    assert.throws(() => make(() => {}), /options must be an object such as/);
    assert.throws(() => make(null), /options must be an object such as/);
    assert.throws(() => make([]), /options must be an object such as/);
    assert.throws(() => make({ onResumeRefused: undefined }), /onResumeRefused must be a function/);
    assert.throws(() => make({ onresumerefused() {} }), /unknown option: onresumerefused \(did you mean onResumeRefused\?\)/);
    assert.throws(() => make({ volume: 1 }), /unknown option: volume$/);
  }
});

test("the scan pauses what is playing and resumes only that, following pause-all", () => {
  const playing = new FakeMedia(true);
  const stopped = new FakeMedia();
  const broken = Object.assign(new FakeMedia(true), { error: {} }); // paused stays false after an error
  const svg = new FakeSvg();
  const stoppedSvg = new FakeSvg();
  stoppedSvg.pauseAnimations();
  const running = new FakeAnimation();
  const others = ["paused", "finished", "idle"].map((playState) => Object.assign(new FakeAnimation(), { playState }));
  const { ctx, AllMediaAndAnimationsPausable } = loadPage({
    media: [playing, stopped, broken], svgs: [svg, stoppedSvg], animations: [running, ...others],
  });

  ctx.subscribeToSuperTimerGlobalPause(new AllMediaAndAnimationsPausable());
  assert.deepEqual(playing.calls, []);
  ctx.pauseAllSuperTimers();
  assert.equal(playing.paused, true);
  assert.equal(svg.animationsPaused(), true);
  assert.equal(running.playState, "paused");
  ctx.resumeAllSuperTimers();
  assert.equal(playing.paused, false);
  assert.equal(svg.animationsPaused(), false);
  assert.equal(running.playState, "running");

  assert.deepEqual([stopped.calls, broken.calls], [[], []]);
  assert.deepEqual(stoppedSvg.calls, ["pause"]); // only the test's own call
  assert.deepEqual(others.map((animation) => animation.calls), [[], [], []]);
});

test("the scan looks again at each pause, and leaves alone what starts during one", () => {
  const first = new FakeMedia(true);
  const { page, AllMediaAndAnimationsPausable } = loadPage({ media: [first] });
  const scan = new AllMediaAndAnimationsPausable();
  scan.pause();
  const late = new FakeMedia(true);
  page.media = [first, late];
  scan.resume();
  assert.deepEqual(late.calls, []);
  scan.pause();
  assert.deepEqual(late.calls, ["pause"]);
  scan.resume();
  assert.deepEqual([first.paused, late.paused], [false, false]);
});

test("pause() and resume() say whether they changed something, and repeating them is harmless", () => {
  const element = new FakeMedia(true);
  const { MediaPausable } = loadPage({ core: false });
  const pausable = new MediaPausable(element);
  assert.equal(pausable.resume(), false);
  assert.equal(pausable.pause(), true);
  assert.equal(pausable.pause(), false);
  assert.equal(pausable.resume(), true);
  assert.equal(pausable.resume(), false);
  assert.deepEqual(element.calls, ["pause", "play"]);
});

test("one odd item does not stop the others", () => {
  const throwing = Object.assign(new FakeMedia(true), { pause() { throw new Error("odd"); } });
  const last = new FakeMedia(true);
  const { AllMediaAndAnimationsPausable } = loadPage({ media: [throwing, last], svgs: [{}] });
  const scan = new AllMediaAndAnimationsPausable();
  scan.pause();
  scan.resume();
  assert.deepEqual(last.calls, ["pause", "play"]);
  assert.deepEqual(throwing.calls, []);
});

test("media: the add-on lets go when the app plays it during the pause, and ignores late events", async () => {
  const { MediaPausable } = loadPage();

  // The app plays it, then pauses it again: it is the app's now.
  const element = new FakeMedia(true);
  const pausable = new MediaPausable(element);
  pausable.pause();
  element.play();
  element.deliver();
  element.pause();
  pausable.resume();
  assert.equal(element.paused, true);

  // The app plays it, and it is still playing when the pause ends.
  element.play();
  pausable.pause();
  element.deliver();
  element.play();
  element.calls = [];
  pausable.resume();
  assert.deepEqual(element.calls, []);

  // The "play" event of a play() from just before the pause arrives during it.
  const late = new FakeMedia();
  const latePausable = new MediaPausable(late);
  late.play().catch(() => {});
  latePausable.pause();
  late.deliver();
  latePausable.resume();
  assert.equal(late.paused, false);
  await settle();
});

test("media: a new source during the pause means let go, but a load from just before it does not", () => {
  const { MediaPausable } = loadPage();

  const changed = new FakeMedia(true);
  const changedPausable = new MediaPausable(changed);
  changedPausable.pause();
  changed.load("other.mp3"); // and no event delivered yet
  changedPausable.resume();
  assert.equal(changed.paused, true);

  const reloaded = new FakeMedia(true);
  const reloadedPausable = new MediaPausable(reloaded);
  reloadedPausable.pause();
  reloaded.load(); // the same source from the start
  reloaded.deliver();
  reloaded.readyState = 4; // and it has loaded again
  reloadedPausable.resume();
  assert.equal(reloaded.paused, true);

  const sameTask = new FakeMedia(true);
  const sameTaskPausable = new MediaPausable(sameTask);
  sameTaskPausable.pause();
  sameTask.load(); // for example after changing a child <source>, with no event delivered yet
  sameTaskPausable.resume();
  assert.equal(sameTask.paused, true);

  const streamed = new FakeMedia(true);
  const streamedPausable = new MediaPausable(streamed);
  streamedPausable.pause();
  streamed.srcObject = {};
  streamedPausable.resume();
  assert.equal(streamed.paused, true);

  // The game starts a new track, and the menu opens before its events arrive.
  const fresh = new FakeMedia();
  const freshPausable = new MediaPausable(fresh);
  fresh.load("level2.mp3");
  fresh.play().catch(() => {});
  freshPausable.pause();
  fresh.deliver();
  freshPausable.resume();
  assert.equal(fresh.paused, false);

  // Still loading when the menu opens, and the app picks another track meanwhile.
  fresh.load("level3.mp3");
  fresh.play().catch(() => {});
  freshPausable.pause();
  fresh.load("credits.mp3");
  fresh.deliver();
  freshPausable.resume();
  assert.equal(fresh.paused, true);
});

test("media: seeking to the end during the pause does not start it over", () => {
  const { MediaPausable } = loadPage();
  const element = new FakeMedia(true);
  const pausable = new MediaPausable(element);
  pausable.pause();
  element.ended = true;
  pausable.resume();
  assert.deepEqual(element.calls, ["pause"]);
});

test("an element taken out of the page is skipped by the scan, but not by an adapter", () => {
  const scanned = new FakeMedia(true);
  const handed = new FakeMedia(true);
  const svg = new FakeSvg();
  const { ctx, AllMediaAndAnimationsPausable, MediaPausable } = loadPage({ media: [scanned, handed], svgs: [svg] });
  ctx.subscribeToSuperTimerGlobalPause(new AllMediaAndAnimationsPausable());
  ctx.subscribeToSuperTimerGlobalPause(new MediaPausable(handed));
  ctx.pauseAllSuperTimers();
  scanned.isConnected = handed.isConnected = svg.isConnected = false;
  ctx.resumeAllSuperTimers();
  assert.equal(scanned.paused, true);
  assert.equal(svg.animationsPaused(), true);
  assert.equal(handed.paused, false);
});

// Code may be waiting for the animation to finish. The browser cancels CSS animations by itself.
test("an element.animate() animation is resumed even if its element was taken out of the page", () => {
  const target = { isConnected: true };
  const animation = Object.assign(new FakeAnimation(), { effect: { target, pseudoElement: null } });
  const { AllMediaAndAnimationsPausable } = loadPage({ animations: [animation] });
  const pausable = new AllMediaAndAnimationsPausable();
  pausable.pause();
  target.isConnected = false;
  pausable.resume();
  assert.deepEqual(animation.calls, ["pause", "play"]);
  assert.equal(animation.playState, "running");
});

test("an item held by several pausables plays again only when the last one lets go", () => {
  const element = new FakeMedia(true);
  const { ctx, AllMediaAndAnimationsPausable, MediaPausable } = loadPage({ media: [element] });
  const group = new ctx.SuperTimerGroup("music");
  ctx.subscribeToSuperTimerGlobalPause(new AllMediaAndAnimationsPausable());
  group.add(new MediaPausable(element));
  group.add(new MediaPausable(element)); // twice by mistake

  for (const [first, second, releaseFirst, releaseSecond] of [
    [() => ctx.pauseAllSuperTimers(), () => group.pause(), () => ctx.resumeAllSuperTimers(), () => group.resume()],
    [() => group.pause(), () => ctx.pauseAllSuperTimers(), () => group.resume(), () => ctx.resumeAllSuperTimers()],
    [() => group.pause(), () => ctx.pauseAllSuperTimers(), () => ctx.resumeAllSuperTimers(), () => group.resume()],
  ]) {
    element.calls = [];
    first();
    second();
    releaseFirst();
    assert.equal(element.paused, true);
    releaseSecond();
    assert.equal(element.paused, false);
    assert.deepEqual(element.calls, ["pause", "play"]);
  }

  // Touched during the pause: every holder lets go.
  group.pause();
  ctx.pauseAllSuperTimers();
  element.play();
  element.deliver();
  element.pause();
  element.calls = [];
  ctx.resumeAllSuperTimers();
  group.resume();
  assert.deepEqual(element.calls, []);
});

test("a second pause that finds the item playing again pauses it, and gives it back", () => {
  const element = new FakeMedia(true);
  const { MediaPausable } = loadPage();
  const [one, two] = [new MediaPausable(element), new MediaPausable(element)];
  one.pause();
  element.play(); // the app wants it during the first pause
  element.deliver();
  two.pause();
  assert.equal(element.paused, true);
  one.resume(); // it no longer holds the element
  assert.equal(element.paused, true);
  two.resume();
  assert.equal(element.paused, false);
});

test("a second pause stops whatever the app restarted during the first one, with or without an event", () => {
  const media = new FakeMedia(true);
  const animation = new FakeAnimation();
  const svg = new FakeSvg();
  const { AllMediaAndAnimationsPausable } = loadPage({ media: [media], animations: [animation], svgs: [svg] });
  const [one, two] = [new AllMediaAndAnimationsPausable(), new AllMediaAndAnimationsPausable()];
  const stopped = () => [media.paused, animation.playState === "paused", svg.animationsPaused()];
  one.pause();
  media.play(); // its "play" event has not arrived yet
  animation.play();
  svg.unpauseAnimations();
  two.pause();
  assert.deepEqual(stopped(), [true, true, true]);
  one.resume(); // it no longer holds them
  assert.deepEqual(stopped(), [true, true, true]);
  two.resume();
  assert.deepEqual(stopped(), [false, false, false]);
});

test("a second pause does not take over an animation the app paused with CSS during the first one", () => {
  const element = cssElement("spin", "running");
  const animation = new FakeAnimation({ name: "spin", element });
  const { AllMediaAndAnimationsPausable } = loadPage({ animations: [animation] });
  const [one, two] = [new AllMediaAndAnimationsPausable(), new AllMediaAndAnimationsPausable()];
  one.pause();
  element.style.animationPlayState = "paused";
  two.pause();
  one.resume();
  two.resume();
  assert.equal(animation.playState, "paused");
});

test("a pausable that lost the item cannot resume it a second time", async () => {
  const context = new FakeAudioContext();
  const { AudioContextPausable } = loadPage();
  const [one, two] = [new AudioContextPausable(context), new AudioContextPausable(context)];
  one.pause();
  await context.finishSteps();
  context.resume(); // by the app
  await context.finishSteps();
  two.pause();
  await context.finishSteps();
  context.calls = [];
  two.resume(); // still coming back
  one.resume();
  assert.deepEqual(context.calls, ["resume"]);
});

test("an item an adapter was bringing back is still the adapter's when the scan pauses it", () => {
  const element = Object.assign(new FakeMedia(true), { answer: "waits" });
  const { MediaPausable, AllMediaAndAnimationsPausable } = loadPage({ media: [element] });
  const adapter = new MediaPausable(element);
  const scan = new AllMediaAndAnimationsPausable();
  adapter.pause();
  adapter.resume();
  scan.pause();
  element.isConnected = false;
  scan.resume();
  assert.equal(element.paused, false);
});

test("listeners exist only while the add-on holds something", async () => {
  const media = new FakeMedia(true);
  const animation = new FakeAnimation();
  const context = new FakeAudioContext();
  const { AllMediaAndAnimationsPausable, AudioContextPausable } = loadPage({ media: [media], animations: [animation] });
  const items = [media, animation, context];
  const counts = () => items.map((item) => item.listeners.length > 0);
  const pausables = [new AllMediaAndAnimationsPausable(), new AudioContextPausable(context)];
  assert.deepEqual(counts(), [false, false, false]);
  pausables.forEach((pausable) => pausable.pause());
  assert.deepEqual(counts(), [true, true, true]);
  pausables.forEach((pausable) => pausable.resume());
  assert.deepEqual(counts(), [false, false, true]); // until the context really runs
  await context.finishSteps();
  assert.deepEqual(counts(), [false, false, false]);

  pausables.forEach((pausable) => pausable.pause());
  await context.finishSteps();
  media.play();
  media.deliver();
  animation.cancel();
  animation.deliver();
  context.close();
  context.deliver();
  assert.deepEqual(counts(), [false, false, false]); // let go
});

test("animations: finished, cancelled, or replayed during the pause means let go", () => {
  const animations = Array.from({ length: 5 }, () => new FakeAnimation());
  const [finished, cancelled, replayed, cameAndWent, untouched] = animations;
  const { AllMediaAndAnimationsPausable } = loadPage({ animations });
  const scan = new AllMediaAndAnimationsPausable();
  scan.pause();
  finished.finish();
  cancelled.cancel();
  replayed.play();
  cameAndWent.cancel();
  cameAndWent.deliver();
  cameAndWent.pause(); // paused again by the app
  for (const animation of animations) {
    animation.calls = [];
  }
  scan.resume();
  assert.deepEqual(animations.map((animation) => animation.playState), ["finished", "idle", "running", "paused", "running"]);
  assert.deepEqual(animations.map((animation) => animation.calls), [[], [], [], [], ["play"]]);
  assert.equal(untouched.playState, "running");
});

test("animations: a restart from just before the pause sends a late cancel event, which is ignored", () => {
  const animation = new FakeAnimation();
  const { AllMediaAndAnimationsPausable } = loadPage({ animations: [animation] });
  const scan = new AllMediaAndAnimationsPausable();
  animation.cancel();
  animation.play();
  scan.pause();
  animation.deliver();
  scan.resume();
  assert.equal(animation.playState, "running");
});

test("CSS animations: one the app paused with CSS during the pause stays paused", () => {
  const cases = [
    // names, states before, states after, is it resumed?
    ["spin", "running", "running", true],
    ["spin", "running", "paused", false],
    ["spin", "paused", "paused", true], // it was running through the API although its CSS said paused
    ["spin", "paused", "running", true],
    ["fade, spin", "running", "running", true], // a list shorter than the names repeats
    ["fade, spin", "running, running", "paused, running", true], // only the other one was paused
    ["fade, spin", "running, running", "running, paused", false],
    ["fade, spin, glow", "running, running", "running, paused", false],
    ["fade, glow, spin", "running, running", "paused, running", false], // the third name uses the first value
    ["spin, spin", "running, paused", "running, paused", true], // cannot tell which, but nothing changed
    ["spin, spin", "running, running", "paused, running", false], // cannot tell which: left paused
    ["spin, spin", "running, paused", "running, running", true],
    ['"my spin"', "running", "paused", false], // a quoted name matches nothing, so every value counts
  ];
  for (const [names, before, after, resumed] of cases) {
    const element = cssElement(names, before);
    const animation = new FakeAnimation({ name: "spin", element });
    const { AllMediaAndAnimationsPausable } = loadPage({ animations: [animation] });
    const scan = new AllMediaAndAnimationsPausable();
    scan.pause();
    element.style.animationPlayState = after;
    scan.resume();
    assert.equal(animation.playState, resumed ? "running" : "paused", `${names}: ${before} -> ${after}`);
  }

  // A pseudo-element has a style of its own.
  const element = { ...cssElement("none", "paused"), pseudoStyle: cssElement("spin", "running").style };
  const before = new FakeAnimation({ name: "spin", element, pseudoElement: "::before" });
  const { AllMediaAndAnimationsPausable } = loadPage({ animations: [before] });
  const scan = new AllMediaAndAnimationsPausable();
  scan.pause();
  element.pseudoStyle.animationPlayState = "paused";
  scan.resume();
  assert.equal(before.playState, "paused");
});

test("SVG: nested <svg> elements pause and resume with their own clock or a shared one", () => {
  for (const shared of [false, true]) {
    const outer = new FakeSvg();
    const inner = new FakeSvg(shared ? outer : undefined);
    const { AllMediaAndAnimationsPausable } = loadPage({ svgs: [outer, inner] });
    const scan = new AllMediaAndAnimationsPausable();
    scan.pause();
    assert.deepEqual([outer.animationsPaused(), inner.animationsPaused()], [true, true]);
    scan.resume();
    assert.deepEqual([outer.animationsPaused(), inner.animationsPaused()], [false, false]);
    assert.deepEqual(inner.calls, shared ? [] : ["pause", "unpause"]);

    scan.pause();
    outer.unpauseAnimations(); // by the app
    outer.calls = [];
    scan.resume();
    assert.deepEqual(outer.calls, []);
  }
});

test("AudioContext: pauses only a running one, and resumes it", async () => {
  const { AudioContextPausable } = loadPage();
  for (const browser of ["chrome", "firefox"]) {
    const context = new FakeAudioContext(browser);
    const pausable = new AudioContextPausable(context);
    pausable.pause();
    await context.finishSteps();
    assert.equal(context.state, "suspended");
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running");
    assert.deepEqual(context.calls, ["suspend", "resume"]);

    for (const state of ["suspended", "closed", "interrupted"]) {
      const other = Object.assign(new FakeAudioContext(browser), { state });
      const otherPausable = new AudioContextPausable(other);
      otherPausable.pause();
      otherPausable.resume();
      assert.deepEqual(other.calls, []);
    }
  }
});

test("AudioContext: quick pauses and resumes end in the right state in both browsers", async () => {
  const { AudioContextPausable } = loadPage();
  for (const browser of ["chrome", "firefox"]) {
    // Resumed before suspend() took effect.
    const context = new FakeAudioContext(browser);
    const pausable = new AudioContextPausable(context);
    pausable.pause();
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running", browser);
    assert.deepEqual(context.calls, ["suspend", "resume"]);

    // Paused again before resume() took effect, then resumed: the sound must not leak into the pause.
    pausable.pause();
    await context.finishSteps();
    pausable.resume();
    pausable.pause();
    await context.step(); // the outdated resume
    context.deliver();
    await context.finishSteps();
    assert.equal(context.state, "suspended", browser);
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running", browser);

    // Paused again after the first suspend() took effect, but before resume() did.
    pausable.pause();
    pausable.resume();
    await context.step();
    context.deliver();
    pausable.pause();
    await context.finishSteps();
    assert.equal(context.state, "suspended", browser);
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running", browser);
  }
});

test("AudioContext: an older resume() that takes effect after a new pause does not start the sound", async () => {
  for (const browser of ["chrome", "firefox"]) {
    const { clock, AudioContextPausable } = loadPage();
    const context = new FakeAudioContext(browser);
    const pausable = new AudioContextPausable(context);
    pausable.pause();
    await context.finishSteps();
    pausable.resume();
    pausable.pause();
    assert.equal(context.listeners.length, 1);
    await context.step(undefined, 1); // the new suspend() first
    context.deliver();
    clock.now += 900;
    await context.step(); // then the older resume()
    assert.equal(context.state, "running");
    context.deliver();
    await context.finishSteps();
    assert.equal(context.state, "suspended", browser);
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running", browser);

    // The same, but the pause ends before the late start is stopped: it may simply keep running.
    pausable.pause();
    await context.finishSteps();
    pausable.resume();
    pausable.pause();
    await context.step(undefined, 1);
    await context.step();
    pausable.resume();
    await context.finishSteps();
    assert.equal(context.state, "running", browser);
  }
});

test("AudioContext: a start long after a quick change, or after a plain pause, is the app's", async () => {
  for (const [quick, waitMs] of [[true, 1100], [false, 0]]) {
    const { clock, AudioContextPausable } = loadPage();
    const context = new FakeAudioContext();
    const pausable = new AudioContextPausable(context);
    pausable.pause();
    await context.finishSteps();
    if (quick) {
      pausable.resume();
      pausable.pause();
      await context.finishSteps();
    }
    clock.now += waitMs;
    context.resume(); // by the app
    await context.finishSteps();
    assert.equal(context.state, "running");
    context.calls = [];
    pausable.resume();
    assert.deepEqual(context.calls, []);
  }
});

test("AudioContext: a resume that reports success before the sound is back still counts as coming back", async () => {
  const { clock, AudioContextPausable } = loadPage();
  const context = new FakeAudioContext("firefox");
  const pausable = new AudioContextPausable(context);
  pausable.pause();
  await context.finishSteps();
  pausable.resume();
  await context.step();
  context.events = [];
  context.state = "suspended"; // Firefox was still busy with an earlier suspend()
  context.calls = [];
  pausable.pause();
  assert.deepEqual(context.calls, ["suspend"]);
  await context.finishSteps();
  pausable.resume();
  await context.finishSteps();
  assert.equal(context.state, "running");

  // Much later, a suspended context is one the app suspended.
  pausable.pause();
  await context.finishSteps();
  pausable.resume();
  await context.step();
  context.events = [];
  clock.now += 1100;
  context.state = "suspended";
  context.calls = [];
  pausable.pause();
  pausable.resume();
  assert.deepEqual(context.calls, []);
});

test("AudioContext: a state change from outside means let go", async () => {
  const { AudioContextPausable } = loadPage();
  for (const browser of ["chrome", "firefox"]) {
    for (const change of [
      (context) => context.resume(),
      (context) => context.close(),
      (context) => {
        context.state = "interrupted";
        context.send("statechange");
      },
    ]) {
      const context = new FakeAudioContext(browser);
      const pausable = new AudioContextPausable(context);
      pausable.pause();
      await context.finishSteps();
      change(context);
      await context.finishSteps();
      const state = context.state;
      context.deliver();
      context.calls = [];
      pausable.resume();
      assert.deepEqual(context.calls, [], browser);
      assert.equal(context.state, state);
    }
  }

  // Closed at the last moment, or before suspend() took effect: nothing is reported.
  const refusals = [];
  const context = new FakeAudioContext();
  const pausable = new AudioContextPausable(context, { onResumeRefused: (event) => refusals.push(event) });
  pausable.pause();
  await context.finishSteps();
  pausable.resume();
  context.state = "closed";
  await context.step(refusal("InvalidStateError"));
  assert.equal(refusals.length, 0);

  const failing = new FakeAudioContext();
  const failingPausable = new AudioContextPausable(failing);
  failingPausable.pause();
  await failing.step(refusal("InvalidStateError")); // suspend() failed
  failing.calls = [];
  failingPausable.resume();
  assert.deepEqual(failing.calls, []);
});

test("a refused resume is told once, with the item, its kind, and the error, and never throws", async () => {
  const media = Object.assign(new FakeMedia(true), { answer: "NotAllowedError" });
  const throwing = Object.assign(new FakeMedia(true), { answer: "throws" });
  const animation = Object.assign(new FakeAnimation(), { playError: refusal("InvalidStateError") });
  const context = new FakeAudioContext();
  const { ctx, uncaught, AllMediaAndAnimationsPausable, AudioContextPausable } = loadPage({ media: [media, throwing], animations: [animation] });
  const told = [];
  const onResumeRefused = (event) => told.push(event);
  ctx.subscribeToSuperTimerGlobalPause(new AllMediaAndAnimationsPausable({ onResumeRefused }));
  ctx.subscribeToSuperTimerGlobalPause(new AudioContextPausable(context, { onResumeRefused }));

  ctx.pauseAllSuperTimers();
  await context.finishSteps();
  ctx.resumeAllSuperTimers();
  assert.equal(told.length, 0); // never from inside resumeAllSuperTimers()
  await context.step(refusal("NotAllowedError"));
  assert.deepEqual(told.map(({ item, kind, error }) => [item, kind, error.name]), [
    [media, "media", "NotAllowedError"],
    [throwing, "media", "InvalidStateError"],
    [animation, "animation", "InvalidStateError"],
    [context, "audio-context", "NotAllowedError"],
  ]);

  // Refused items are let go: the next pause and resume leave them alone.
  media.calls = [];
  ctx.pauseAllSuperTimers();
  ctx.resumeAllSuperTimers();
  await settle();
  assert.deepEqual(media.calls, []);
  assert.equal(told.length, 4);
  assert.equal(uncaught.length, 0);
});

test("without a callback, a refused resume is silent", async () => {
  const media = Object.assign(new FakeMedia(true), { answer: "NotAllowedError" });
  const { warnings, uncaught, AllMediaAndAnimationsPausable } = loadPage({ media: [media] });
  const stray = [];
  const onStray = (error) => stray.push(error);
  process.on("unhandledRejection", onStray);
  const scan = new AllMediaAndAnimationsPausable();
  scan.pause();
  scan.resume();
  await settle();
  await settle();
  process.off("unhandledRejection", onStray);
  assert.deepEqual([warnings, uncaught, stray], [[], [], []]);
});

test("an interrupted resume is not a refusal, and an outdated result is ignored", async () => {
  const { MediaPausable } = loadPage();
  const told = [];
  const element = Object.assign(new FakeMedia(true), { answer: "waits" }); // buffering
  const pausable = new MediaPausable(element, { onResumeRefused: (event) => told.push(event) });
  pausable.pause();
  pausable.resume();
  pausable.pause(); // rejects the waiting play() with AbortError
  await settle();
  element.answer = "plays";
  pausable.resume();
  await settle();
  assert.equal(element.paused, false);
  assert.equal(told.length, 0);

  // The app pauses it while it is still coming back: interrupted, not refused.
  element.answer = "waits";
  pausable.pause();
  pausable.resume();
  element.pause();
  await settle();
  assert.equal(told.length, 0);
  element.answer = "plays";
  element.play();

  // The same, with a new pause before the interruption is known: it stays the app's.
  element.answer = "waits";
  pausable.pause();
  pausable.resume();
  element.pause();
  pausable.pause();
  pausable.resume();
  await settle();
  assert.equal(element.paused, true);
  assert.equal(told.length, 0);
});

test("a refusal is not lost when a new pause comes before it is known", async () => {
  const told = [];
  const element = Object.assign(new FakeMedia(true), { answer: "NotAllowedError" });
  const { MediaPausable } = loadPage();
  const pausable = new MediaPausable(element, { onResumeRefused: ({ error }) => told.push(error.name) });
  const other = new MediaPausable(element); // has no callback
  pausable.pause();
  pausable.resume();
  other.pause();
  await settle();
  assert.deepEqual(told, []); // still paused, so nothing to tell yet
  other.resume();
  await settle();
  assert.deepEqual(told, ["NotAllowedError"]);
});

test("every pausable that held the item is told about a refusal, each callback once", async () => {
  const told = [];
  const element = Object.assign(new FakeMedia(true), { answer: "NotAllowedError" });
  const { MediaPausable, AllMediaAndAnimationsPausable } = loadPage({ media: [element] });
  const shared = () => told.push("shared");
  const pausables = [
    new AllMediaAndAnimationsPausable({ onResumeRefused: () => told.push("scan") }),
    new MediaPausable(element, { onResumeRefused: shared }),
    new MediaPausable(element, { onResumeRefused: shared }),
    new MediaPausable(element),
  ];
  pausables.forEach((pausable) => pausable.pause());
  pausables.forEach((pausable) => pausable.resume());
  await settle();
  assert.deepEqual(told, ["scan", "shared"]);
});

test("an error in the callback is reported as an uncaught error, and the other callbacks still run", async () => {
  const told = [];
  const element = Object.assign(new FakeMedia(true), { answer: "NotAllowedError" });
  const { uncaught, MediaPausable } = loadPage();
  const pausables = [
    new MediaPausable(element, { onResumeRefused() { throw new Error("from the callback"); } }),
    new MediaPausable(element, { onResumeRefused: () => told.push("second") }),
  ];
  pausables.forEach((pausable) => pausable.pause());
  pausables.forEach((pausable) => pausable.resume());
  await settle();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(told, ["second"]);
  assert.deepEqual(uncaught.map((error) => error.message), ["from the callback"]);
});

test("a pausable added during a pause pauses its item at once, and removing it resumes the item", () => {
  const element = new FakeMedia(true);
  const { ctx, MediaPausable } = loadPage();
  const pausable = new MediaPausable(element);
  ctx.pauseAllSuperTimers();
  ctx.subscribeToSuperTimerGlobalPause(pausable);
  assert.equal(element.paused, true);
  ctx.unsubscribeFromSuperTimerGlobalPause(pausable);
  assert.equal(element.paused, false);
});

// A page whose frames the test runs: frame(ms) moves the clock, then runs the requested callbacks
// as a browser runs one animation frame.
function loadFrames({ order = [coreSource, extrasSource], core } = {}) {
  const clock = { now: 1000 };
  const requests = new Map();
  const warnings = [];
  let lastId = 0;
  const ctx = {
    console: { warn: (message) => warnings.push(message) },
    performance: { now: () => clock.now },
    setTimeout: () => 0,
    clearTimeout() {},
    requestAnimationFrame(fn) {
      lastId += 1;
      requests.set(lastId, fn);
      return lastId;
    },
    cancelAnimationFrame: (id) => requests.delete(id),
  };
  vm.createContext(ctx);
  for (const source of core === undefined ? order : [core, extrasSource]) {
    vm.runInContext(source, ctx);
  }
  return {
    ctx,
    clock,
    requests,
    warnings,
    FrameLoop: ctx.SuperTimeoutExtras.FrameLoop,
    // lateMs: how long after the frame's own time its callbacks run. frameClock: what the browser
    // adds to that time when it counts from another moment than performance.now().
    frame(ms = 16, lateMs = 0, frameClock = 0) {
      clock.now += ms;
      const time = clock.now + frameClock;
      clock.now += lateMs;
      for (const id of [...requests.keys()]) {
        const fn = requests.get(id);
        if (fn) {
          requests.delete(id);
          fn(time);
        }
      }
    },
  };
}

test("FrameLoop calls back on every frame, with this as the loop, frame.delta, and frame.runTime", () => {
  const { ctx, requests, FrameLoop, frame } = loadFrames();
  const calls = [];
  const loop = new FrameLoop(function (...args) {
    calls.push({ self: this, args });
  });
  assert.equal(calls.length, 0); // never during new
  assert.equal(requests.size, 1);
  frame(5);
  frame(16);
  frame(17);
  assert.deepEqual(calls.map(({ args }) => [args.length, args[0].delta, args[0].runTime]), [[1, 0, 0], [1, 16, 16], [1, 17, 33]]);
  assert.ok(calls.every(({ self }) => self === loop));
  assert.notEqual(calls[0].args[0], calls[1].args[0]); // a new object each time
  assert.deepEqual(Object.keys(calls[0].args[0]), ["delta", "runTime"]);

  assert.ok(loop instanceof FrameLoop);
  assert.equal(loop.status, "running");
  assert.deepEqual([loop.delay, loop.remainingTime], [undefined, undefined]);
  assert.equal(ctx.getActiveSuperTimerCount(), 1);
  loop.clear();
  assert.equal(requests.size, 0);
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
});

test("FrameLoop caps frame.delta at maxDelta, and frame.runTime adds up the capped deltas", () => {
  for (const [options, expected] of [
    [undefined, [0, 100, 100, 16]],
    [{}, [0, 100, 100, 16]],
    [{ maxDelta: 50 }, [0, 50, 50, 16]],
    [{ maxDelta: 0.5 }, [0, 0.5, 0.5, 0.5]],
    [{ maxDelta: Infinity }, [0, 100, 5000, 16]],
  ]) {
    const { FrameLoop, frame } = loadFrames();
    const frames = [];
    const loop = new FrameLoop((info) => frames.push(info), options);
    [16, 100, 5000, 16].forEach((ms) => frame(ms));
    assert.deepEqual(frames.map(({ delta }) => delta), expected);
    assert.equal(frames[3].runTime, expected.reduce((sum, delta) => sum + delta, 0));
    loop.clear();
  }
});

test("FrameLoop leaves every pause out of its times, and runTime goes on after a resume", () => {
  const { ctx, clock, requests, FrameLoop, frame } = loadFrames();
  const group = new ctx.SuperTimerGroup("enemies");
  const frames = [];
  const loop = new FrameLoop((info) => frames.push([info.delta, info.runTime]));
  group.add(loop);
  frame();
  frame(20);
  for (const [hold, release] of [
    [() => loop.pause(), () => loop.resume()],
    [() => ctx.pauseAllSuperTimers(), () => ctx.resumeAllSuperTimers()],
    [() => group.pause(), () => group.resume()],
  ]) {
    clock.now += 6;
    hold();
    assert.equal(loop.status, "paused");
    assert.equal(requests.size, 0);
    frame(60000);
    release();
    frame(4);
  }
  assert.deepEqual(frames, [[0, 0], [20, 20], [10, 30], [10, 40], [10, 50]]);
  loop.clear();
});

test("start() and restart() begin FrameLoop's times again, and leave earlier frames as they were", () => {
  const { ctx, requests, FrameLoop, frame } = loadFrames();
  const frames = [];
  let restartNow = false;
  const loop = FrameLoop.createStopped(function (info) {
    if (restartNow) {
      restartNow = false;
      this.restart();
    }
    frames.push(info);
  });
  const times = () => frames.map(({ delta, runTime }) => [delta, runTime]);
  assert.equal(loop.status, "idle");
  assert.equal(requests.size, 0);
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
  assert.equal(loop.start(), true);
  assert.equal(frames.length, 0);
  frame();
  frame();
  restartNow = true;
  frame();
  assert.equal(requests.size, 1);
  frame();
  frame();
  assert.deepEqual(times(), [[0, 0], [16, 16], [16, 32], [0, 0], [16, 16]]);

  loop.clear();
  loop.restart();
  frame();
  assert.deepEqual(times().at(-1), [0, 0]);
  loop.clear();
});

test("two FrameLoops keep their own times and settings", () => {
  const { FrameLoop, frame } = loadFrames();
  const seen = { a: null, b: null };
  const a = new FrameLoop((info) => (seen.a = info), { maxDelta: 10 });
  frame();
  frame();
  const b = new FrameLoop((info) => (seen.b = info));
  frame();
  frame();
  assert.deepEqual([seen.a.runTime, seen.b.runTime], [30, 16]);
  a.clear();
  b.clear();
});

test("a throwing FrameLoop callback stops only that frame", () => {
  const { requests, FrameLoop, frame } = loadFrames();
  let calls = 0;
  const loop = new FrameLoop(() => {
    calls += 1;
    if (calls === 1) {
      throw new Error("from the callback");
    }
  });
  assert.throws(() => frame(), /from the callback/);
  assert.equal(loop.status, "running");
  assert.equal(requests.size, 1);
  frame();
  assert.equal(calls, 2);
  loop.clear();
});

test("FrameLoop follows the rules for all super timers", () => {
  const { ctx, warnings, requests, FrameLoop, frame } = loadFrames();
  let calls = 0;
  ctx.pauseAllSuperTimers();
  const loop = new FrameLoop(() => (calls += 1));
  assert.equal(loop.status, "paused");
  assert.deepEqual(loop.getPausedBy().global, true);
  frame();
  assert.equal(calls, 0);
  loop.resume({ ignoreGlobalPause: true });
  frame();
  assert.equal(calls, 1);
  ctx.resumeAllSuperTimers();
  assert.equal(requests.size, 1);

  assert.throws(() => ctx.subscribeToSuperTimerGlobalPause(loop), /does not accept a timer/);
  assert.equal(loop.start(), false);
  assert.match(warnings[0], /^FrameLoop\.start\(\) was ignored: .* Use FrameLoop\.createStopped\(\)/);

  const group = new ctx.SuperTimerGroup();
  group.add(loop);
  assert.equal(group.clearTimers(), 1);
  assert.equal(loop.status, "cleared");
});

test("FrameLoop checks its callback and options, and a failed call does not stop the next loop", () => {
  const { FrameLoop } = loadFrames();
  const callback = () => {};
  for (const make of [(...args) => new FrameLoop(...args), (...args) => FrameLoop.createStopped(...args)]) {
    assert.throws(() => make(), /FrameLoop needs a callback function/);
    assert.throws(() => make({}), /FrameLoop needs a callback function/);
    assert.throws(() => make(callback, 50), /FrameLoop options must be an object such as \{ maxDelta: 50 \}/);
    assert.throws(() => make(callback, null), /options must be an object/);
    assert.throws(() => make(callback, { maxdelta: 50 }), /unknown option: maxdelta \(did you mean maxDelta\?\)/);
    assert.throws(() => make(callback, { fps: 50 }), /unknown option: fps$/);
    for (const maxDelta of [0, -1, NaN, -Infinity, "50", undefined, null]) {
      assert.throws(() => make(callback, { maxDelta }), /maxDelta must be a positive number of milliseconds, or Infinity/);
    }
  }
  const loop = new FrameLoop(callback);
  assert.equal(loop.status, "running");
  loop.clear();
});

test("FrameLoop.createStopped works off its class, for subclasses, and with an option getter that makes loops", () => {
  const { FrameLoop, frame } = loadFrames();
  const { createStopped } = FrameLoop;
  const plain = createStopped(() => {});
  assert.equal(plain.status, "idle");
  assert.ok(plain instanceof FrameLoop);

  class GameLoop extends FrameLoop {
    ticks = 0;
    constructor(options) {
      super(() => (this.ticks += 1), options);
    }
  }
  const game = new GameLoop();
  frame();
  frame();
  assert.equal(game.ticks, 2);
  assert.ok(game instanceof GameLoop && game instanceof FrameLoop);
  assert.ok(GameLoop.createStopped(undefined) instanceof GameLoop);

  let inner;
  const outer = FrameLoop.createStopped(() => {}, {
    get maxDelta() {
      inner = new FrameLoop(() => {});
      return 50;
    },
  });
  assert.deepEqual([outer.status, inner.status], ["idle", "running"]);
  game.clear();
  inner.clear();
});

test("FrameLoop finds the core whichever file loads first, and says clearly when it cannot", () => {
  const { FrameLoop, frame } = loadFrames({ order: [extrasSource, coreSource] });
  let calls = 0;
  const loop = new FrameLoop(() => (calls += 1));
  frame();
  assert.equal(calls, 1);
  loop.clear();

  // Not loaded yet: the next try, after it has loaded, works.
  const late = loadFrames({ order: [extrasSource] });
  assert.throws(() => new late.FrameLoop(() => {}), /FrameLoop needs supertimeout\.js, which is not loaded/);
  vm.runInContext(coreSource, late.ctx);
  assert.equal(new late.FrameLoop(() => {}).status, "running");

  // A 2.0.0 core has no hook, and a later one may have a different hook.
  const marker = "{ value: Object.freeze({ version: VERSION, internals }) }";
  assert.ok(coreSource.includes(marker));
  for (const other of [
    '{ value: Object.freeze({ version: "2.0.0" }) }',
    '{ value: Object.freeze({ version: "2.0.0", internals: { ...internals, revision: 2 } }) }',
  ]) {
    const old = loadFrames({ core: coreSource.replace(marker, () => other) });
    assert.throws(() => new old.FrameLoop(() => {}), /FrameLoop .* does not work with supertimeout\.js 2\.0\.0; load the same version of both files/);
    assert.equal(old.ctx.getActiveSuperTimerCount(), 0);
  }
});

test("a FrameLoop follows the global pause of another copy of the core, whose groups refuse it", () => {
  const { ctx, FrameLoop, frame } = loadFrames();
  const own = ctx.SuperTimeout;
  const guardKey = 'Symbol.for("SuperTimeout-JS")';
  vm.runInContext(coreSource.replace(guardKey, 'Symbol("separate copy")'), ctx);
  assert.notEqual(ctx.SuperTimeout, own);
  let calls = 0;
  const loop = new FrameLoop(() => (calls += 1));
  frame();
  ctx.pauseAllSuperTimers();
  frame();
  assert.deepEqual([calls, loop.status], [1, "paused"]);
  ctx.resumeAllSuperTimers();
  frame();
  assert.equal(calls, 2);
  assert.throws(() => new ctx.SuperTimerGroup().add(loop), /does not accept a timer from another copy/);
  loop.clear();
});

test("FrameLoop names the browser function that is missing", () => {
  for (const name of ["requestAnimationFrame", "cancelAnimationFrame"]) {
    const { ctx, FrameLoop } = loadFrames();
    delete ctx[name];
    assert.throws(() => new FrameLoop(() => {}), new RegExp("FrameLoop needs " + name + "\\(\\), which does not exist here"));
  }
});

test("where requestAnimationFrame exists but fails, FrameLoop says so and leaves no broken timer behind", () => {
  // Chrome does this in a worker that another worker started.
  const { ctx, FrameLoop, frame } = loadFrames();
  const request = ctx.requestAnimationFrame;
  ctx.requestAnimationFrame = () => {
    throw new Error("not supported in this Worker");
  };
  for (const make of [() => new FrameLoop(() => {}), () => FrameLoop.createStopped(() => {})]) {
    assert.throws(make, /FrameLoop needs requestAnimationFrame\(\), which does not work here: not supported in this Worker/);
  }
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
  ctx.pauseAllSuperTimers();
  ctx.resumeAllSuperTimers(); // must not start a broken loop

  ctx.requestAnimationFrame = request;
  let calls = 0;
  const loop = new FrameLoop(() => (calls += 1));
  frame();
  assert.equal(calls, 1);
  loop.clear();
});

test("FrameLoop leaves pauses out where frame times count from another moment, as in Chrome 106's workers", () => {
  const { clock, FrameLoop, frame } = loadFrames();
  const sinceBoot = 414055573; // as measured on an Android 6 phone
  const deltas = [];
  const loop = new FrameLoop(({ delta }) => deltas.push(delta), { maxDelta: Infinity });
  // Callbacks run 9, 2, 0, and 5 ms after the frame's time; the frames themselves are 16 ms apart.
  frame(16, 9, sinceBoot);
  frame(7, 2, sinceBoot);
  frame(14, 0, sinceBoot);
  for (const lateMs of [5, 1, 12, 0, 3]) {
    frame(16, lateMs, sinceBoot);
    clock.now -= lateMs; // the next frame is again 16 ms after this one
  }
  assert.deepEqual(deltas.slice(3), [16, 16, 16, 16, 16]); // steady, however late the callbacks run
  assert.ok(deltas.slice(0, 3).every((delta) => delta >= 0 && delta <= 16), String(deltas));

  deltas.length = 0;
  clock.now += 6;
  loop.pause();
  clock.now += 60000;
  loop.resume();
  frame(10, 0, sinceBoot);
  frame(16, 0, sinceBoot);
  assert.deepEqual(deltas, [16, 16]);
  loop.clear();
});

test("FrameLoop keeps the right total when a frame's callbacks run seconds late", () => {
  const { FrameLoop, frame } = loadFrames();
  let info;
  const loop = new FrameLoop((frameInfo) => (info = frameInfo), { maxDelta: Infinity });
  frame();
  frame(16, 3000); // something else on the page was slow in this frame
  frame(16);
  frame(16);
  assert.ok(Math.abs(info.runTime - 3048) <= 1, String(info.runTime));
  assert.equal(info.delta, 16);
  loop.clear();
});

test("FrameLoop uses the browser's frame times as they are where their clock is right", () => {
  const { clock, FrameLoop, frame } = loadFrames();
  const deltas = [];
  const loop = new FrameLoop(({ delta }) => deltas.push(delta));
  for (const lateMs of [9, 2, 14, 0, 5]) {
    frame(16, lateMs);
    clock.now -= lateMs; // the next frame is 16 ms after this one, however late its callbacks ran
  }
  assert.deepEqual(deltas.slice(1), [16, 16, 16, 16]);
  loop.clear();
});
