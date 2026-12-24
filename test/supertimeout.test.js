"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// package.test.js runs this file a second time on the code of supertimeout.mjs.
const sourcePath = process.env.SUPERTIMEOUT_CORE || path.join(__dirname, "..", "supertimeout.js");
const sourceCode = fs.readFileSync(sourcePath, "utf8");

// Node's mock timers do not fake `performance`, so the fake one reads the mocked clock.
// `mockedNow` is captured at load, so a test that reassigns `Date.now` moves only the wall clock.
function loadLibrary(t, { performance = "fake" } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const mockedNow = globalThis.Date.now.bind(globalThis.Date);
  const ctx = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    Date: globalThis.Date,
    Math,
    Number,
    Error,
    Set,
    mockedNow,
  };
  if (performance === "fake") {
    ctx.performance = { now: () => mockedNow() };
  } else if (performance !== "none") {
    ctx.performance = performance;
  }
  vm.runInNewContext(sourceCode, ctx);
  return ctx;
}

function captureWarnings(ctx) {
  const warnings = [];
  ctx.console = { warn: (message) => warnings.push(message) };
  return warnings;
}

function withWallClockOffset(ctx, offsetMs, fn) {
  const original = ctx.Date.now;
  ctx.Date.now = () => ctx.mockedNow() + offsetMs;
  try {
    fn();
  } finally {
    ctx.Date.now = original;
  }
}

// Node's mock timers run every timer due within one tick() at the tick's end time, so one long
// tick() looks to SuperInterval like a single late tick. Advance one period at a time instead.
function tickPeriods(t, periodMs, count) {
  for (let i = 0; i < count; i += 1) {
    t.mock.timers.tick(periodMs);
  }
}

// Makes the next due timer run `lateMs` late: the clock jumps past its due time, then it runs.
function runLate(t, untilDueMs, lateMs) {
  t.mock.timers.setTime(Date.now() + untilDueMs + lateMs);
  t.mock.timers.tick(0);
}

test("with Node's mock timers, an interval keeps its rate once performance.now() is faked as the README says", (t) => {
  const page = vm.createContext({ performance, setTimeout: (...args) => setTimeout(...args), clearTimeout: (id) => clearTimeout(id) });
  vm.runInContext(sourceCode, page);
  // These two lines are the README's advice, in "Testing with fake timers".
  t.mock.timers.enable();
  t.mock.method(performance, "now", () => Date.now());

  const ticks = [];
  const nativeTicks = [];
  const iv = new page.SuperInterval(() => ticks.push(Date.now()), 1000);
  const native = setInterval(() => nativeTicks.push(Date.now()), 1000);
  tickPeriods(t, 1000, 12);
  assert.equal(ticks.length, 12);
  assert.deepEqual(ticks, nativeTicks);
  t.mock.timers.tick(400);
  assert.equal(iv.remainingTime, 600);
  iv.clear();
  clearInterval(native);
});

function loadTwice(t, secondSource) {
  const ctx = loadLibrary(t);
  const warnings = [];
  ctx.console = { warn: (message) => warnings.push(message) };
  vm.runInContext(secondSource, ctx);
  return { ctx, warnings };
}

test("the library uses no DOM or Node-only globals and runs without them", (t) => {
  // Drop comments, then object-literal keys such as `self:` in getPausedBy(), which are not globals.
  const code = sourceCode
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/([{,]\s*)[A-Za-z_$][\w$]*\s*:/g, "$1");
  for (const name of ["window", "document", "navigator", "location", "self", "require", "module", "exports", "process", "Buffer"]) {
    // Property names (`x.self`, `#self`) are not globals either.
    assert.doesNotMatch(code, new RegExp("(?<![.#\\w$])" + name + "\\b"), name + " is referenced");
  }

  // The test context has only timers and JavaScript built-ins: no window, document, or performance.
  const ctx = loadLibrary(t, { performance: "none" });
  assert.equal(vm.runInContext("typeof window + typeof document + typeof performance", ctx), "undefinedundefinedundefined");
  for (const name of ["SuperTimeout", "SuperInterval", "pauseAllSuperTimers", "resumeAllSuperTimers", "unpauseAllSuperTimers", "isSuperTimerGlobalPauseActive", "getActiveSuperTimerCount", "SuperTimerGroup", "subscribeToSuperTimerGlobalPause", "unsubscribeFromSuperTimerGlobalPause", "addSuperPausable", "removeSuperPausable"]) {
    assert.equal(typeof ctx[name], "function", name);
  }
});

test("loading the script twice keeps the first copy so pause-all still reaches every timer", (t) => {
  const ctx = loadLibrary(t);
  const first = {
    SuperTimeout: ctx.SuperTimeout,
    SuperInterval: ctx.SuperInterval,
    pauseAllSuperTimers: ctx.pauseAllSuperTimers,
    resumeAllSuperTimers: ctx.resumeAllSuperTimers,
    unpauseAllSuperTimers: ctx.unpauseAllSuperTimers,
    isSuperTimerGlobalPauseActive: ctx.isSuperTimerGlobalPauseActive,
    getActiveSuperTimerCount: ctx.getActiveSuperTimerCount,
    SuperTimerGroup: ctx.SuperTimerGroup,
    subscribeToSuperTimerGlobalPause: ctx.subscribeToSuperTimerGlobalPause,
    unsubscribeFromSuperTimerGlobalPause: ctx.unsubscribeFromSuperTimerGlobalPause,
    addSuperPausable: ctx.addSuperPausable,
    removeSuperPausable: ctx.removeSuperPausable,
  };
  let calls = 0;
  const early = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);

  const warnings = [];
  ctx.console = { warn: (message) => warnings.push(message) };
  vm.runInContext(sourceCode, ctx);

  for (const name of Object.keys(first)) {
    assert.equal(ctx[name], first[name], name + " was replaced by the second copy");
  }
  assert.deepEqual(warnings, []);

  const late = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);
  assert.equal(late instanceof ctx.SuperTimeout, true);
  assert.equal(ctx.getActiveSuperTimerCount(), 2);

  t.mock.timers.tick(30);
  ctx.pauseAllSuperTimers();
  assert.equal(early.status, "paused");
  assert.equal(late.status, "paused");
  t.mock.timers.tick(500);
  assert.equal(calls, 0);

  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(70);
  assert.equal(calls, 2);
});

test("loading a different version second warns once and keeps the first copy", (t) => {
  const otherVersion = sourceCode.replace(/const VERSION = "[^"]*";/, 'const VERSION = "9.9.9";');
  assert.notEqual(otherVersion, sourceCode);
  const { ctx, warnings } = loadTwice(t, otherVersion);

  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /9\.9\.9/);
  const ownVersion = sourceCode.match(/const VERSION = "([^"]*)";/)[1];
  assert.ok(warnings[0].includes(ownVersion));
  assert.equal(ctx.SuperTimeout.name, "SuperTimeout");

  const timer = new ctx.SuperTimeout(() => {}, 100);
  assert.equal(ctx.getActiveSuperTimerCount(), 1);
  timer.clear();
});

test("loading twice in an environment without console does not throw", (t) => {
  const ctx = loadLibrary(t);
  const otherVersion = sourceCode.replace(/const VERSION = "[^"]*";/, 'const VERSION = "9.9.9";');
  assert.doesNotThrow(() => vm.runInContext(otherVersion, ctx));
});

const libraryNames = ["SuperTimeout", "SuperInterval", "SuperTimerGroup", "pauseAllSuperTimers", "resumeAllSuperTimers", "isSuperTimerGlobalPauseActive", "getActiveSuperTimerCount", "subscribeToSuperTimerGlobalPause", "unsubscribeFromSuperTimerGlobalPause"];

// Loads one more copy that does not stop at the load guard, as a bundled or imported copy will not.
// Returns its functions and leaves the globals as they were.
function loadSeparateCopy(ctx, change = (source) => source) {
  const guardKey = 'Symbol.for("SuperTimeout-JS")';
  assert.equal(sourceCode.split(guardKey).length, 2);
  const before = libraryNames.map((name) => ctx[name]);
  vm.runInContext(change(sourceCode.replace(guardKey, 'Symbol("separate copy")')), ctx);
  const copy = Object.fromEntries(libraryNames.map((name) => [name, ctx[name]]));
  libraryNames.forEach((name, i) => (ctx[name] = before[i]));
  assert.notEqual(copy.SuperTimeout, ctx.SuperTimeout);
  return copy;
}

const withVersion = (version) => (source) => source.replace(/const VERSION = "[^"]*";/, 'const VERSION = "' + version + '";');

test("separate copies share the global pause, whichever copy starts or ends it", (t) => {
  const a = loadLibrary(t);
  const warnings = captureWarnings(a);
  const b = loadSeparateCopy(a);
  const c = loadSeparateCopy(a, withVersion("2.99.0"));
  const fired = [];
  const timers = [a, b, c].map((copy, i) => new copy.SuperTimeout(() => fired.push(i), 100));
  const events = [];
  [a, b, c].forEach((copy, i) => copy.subscribeToSuperTimerGlobalPause({
    pause: () => events.push("pause " + i),
    resume: () => events.push("resume " + i),
  }));

  for (const [pauser, resumer] of [[a, b], [b, c], [c, a]]) {
    t.mock.timers.tick(10);
    pauser.pauseAllSuperTimers();
    resumer.pauseAllSuperTimers(); // already paused: does nothing
    assert.deepEqual(timers.map((timer) => timer.status), ["paused", "paused", "paused"]);
    t.mock.timers.tick(1000);
    resumer.resumeAllSuperTimers();
    assert.deepEqual(timers.map((timer) => timer.remainingTime), Array(3).fill(timers[0].remainingTime));
  }
  assert.deepEqual(events.slice(0, 6), ["pause 0", "pause 1", "pause 2", "resume 0", "resume 1", "resume 2"]);
  assert.equal(events.length, 18);
  assert.equal(timers[0].remainingTime, 70);
  t.mock.timers.tick(70);
  assert.deepEqual(fired, [0, 1, 2]);
  assert.deepEqual(warnings, []);
});

test("a copy that loads during a global pause starts paused, and the count covers every copy", (t) => {
  const a = loadLibrary(t);
  const early = new a.SuperTimeout(() => {}, 100);
  a.pauseAllSuperTimers();
  const b = loadSeparateCopy(a);
  const late = new b.SuperInterval(() => {}, 100);
  assert.deepEqual([late.status, late.getPausedBy().global], ["paused", true]);
  assert.deepEqual([a.getActiveSuperTimerCount(), b.getActiveSuperTimerCount()], [2, 2]);
  b.resumeAllSuperTimers();
  assert.deepEqual([early.status, late.status], ["running", "running"]);
  early.clear();
  assert.deepEqual([a.getActiveSuperTimerCount(), b.getActiveSuperTimerCount()], [1, 1]);
  late.clear();
});

test("isSuperTimerGlobalPauseActive() reports the global pause only, whichever copy changes it", (t) => {
  const a = loadLibrary(t);
  const b = loadSeparateCopy(a);
  const active = () => [a.isSuperTimerGlobalPauseActive(), b.isSuperTimerGlobalPauseActive()];
  assert.deepEqual(active(), [false, false]);

  const timer = new a.SuperTimeout(() => {}, 1000);
  const group = new a.SuperTimerGroup();
  group.add(timer);
  timer.pause();
  group.pause();
  assert.deepEqual(active(), [false, false]); // everything is paused, but not by the global pause
  timer.resume();
  group.resume();

  // Subscribers already see the new state while they are being told.
  const seen = [];
  a.subscribeToSuperTimerGlobalPause({ pause: () => seen.push(...active()), resume: () => seen.push(...active()) });
  b.pauseAllSuperTimers();
  assert.deepEqual(active(), [true, true]);
  assert.deepEqual(loadSeparateCopy(a).isSuperTimerGlobalPauseActive(), true);
  timer.resume({ ignoreGlobalPause: true });
  assert.equal(timer.status, "running");
  assert.deepEqual(active(), [true, true]);
  a.unpauseAllSuperTimers();
  assert.deepEqual(active(), [false, false]);
  assert.deepEqual(seen, [true, true, false, false]);
  timer.clear();
});

test("ignoreGlobalPause ends with that global pause, also when another copy starts the next one", (t) => {
  const a = loadLibrary(t);
  const b = loadSeparateCopy(a);
  const timer = new a.SuperTimeout(() => {}, 1000);
  b.pauseAllSuperTimers();
  assert.equal(timer.resume({ ignoreGlobalPause: true }), true);
  assert.equal(timer.status, "running");
  b.resumeAllSuperTimers();
  b.pauseAllSuperTimers();
  assert.equal(timer.status, "paused");
  a.resumeAllSuperTimers();
  timer.clear();
});

test("errors from pausables in several copies are collected, and every copy still pauses", (t) => {
  const a = loadLibrary(t);
  const b = loadSeparateCopy(a);
  const timers = [new a.SuperTimeout(() => {}, 100), new b.SuperTimeout(() => {}, 100)];
  for (const [copy, name] of [[a, "first"], [b, "second"]]) {
    copy.subscribeToSuperTimerGlobalPause({ pause() { throw new Error(name); }, resume() {} });
  }
  assert.throws(() => b.pauseAllSuperTimers(), (error) => {
    assert.equal(error.name, "AggregateError");
    assert.deepEqual([...error.errors].map((inner) => inner.message), ["first", "second"]);
    return true;
  });
  assert.deepEqual(timers.map((timer) => timer.status), ["paused", "paused"]);
  a.resumeAllSuperTimers();
  timers.forEach((timer) => timer.clear());
});

test("a pausable that ends the global pause at once leaves every copy running", (t) => {
  const a = loadLibrary(t);
  const b = loadSeparateCopy(a);
  const timers = [new a.SuperTimeout(() => {}, 100), new b.SuperTimeout(() => {}, 100)];
  const calls = [];
  a.subscribeToSuperTimerGlobalPause({ pause: () => b.resumeAllSuperTimers(), resume() {} });
  b.subscribeToSuperTimerGlobalPause({ pause: () => calls.push("pause"), resume: () => calls.push("resume") });
  a.pauseAllSuperTimers();
  assert.deepEqual(timers.map((timer) => timer.status), ["running", "running"]);
  assert.equal(calls.length % 2, 0);
  timers.forEach((timer) => timer.clear());
});

test("groups and the global pause refuse timers and groups from another copy", (t) => {
  const a = loadLibrary(t);
  const b = loadSeparateCopy(a);
  const group = new a.SuperTimerGroup("a");
  const timer = new b.SuperTimeout(() => {}, 100);
  const idle = b.SuperInterval.createStopped(() => {}, 100);
  const foreignGroup = new b.SuperTimerGroup("b");
  for (const item of [timer, idle]) {
    assert.throws(() => group.add(item), /add\(\) does not accept a timer from another copy of SuperTimeout-JS/);
    assert.throws(() => a.subscribeToSuperTimerGlobalPause(item), /does not accept a timer; timers already follow/);
  }
  assert.throws(() => group.add(foreignGroup), /add\(\) does not accept a group from another copy/);
  assert.throws(() => a.subscribeToSuperTimerGlobalPause(foreignGroup), /does not accept a SuperTimerGroup/);
  assert.equal(group.size, 0);
  assert.equal(group.add({ pause() {}, resume() {} }), true);
  assert.equal(foreignGroup.add(timer), true);
  timer.clear();
});

test("copies that cannot share the global pause stay separate and warn", (t) => {
  const shape = "protocol: 1, paused: false, pauseId: 0, copies: new Set() }";
  assert.equal(sourceCode.split(shape).length, 3);
  for (const [change, named] of [
    [withVersion("3.0.0"), /3\.0\.0 .*version 2\.x/],
    [(source) => source.replaceAll("protocol: 1", "protocol: 2").replaceAll("protocol !== 1", "protocol !== 2").replaceAll("protocol === 1", "protocol === 2"), /version 2\.x/],
  ]) {
    const a = loadLibrary(t);
    const warnings = captureWarnings(a);
    const b = loadSeparateCopy(a, change);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], named);
    const timers = [new a.SuperTimeout(() => {}, 100), new b.SuperTimeout(() => {}, 100)];
    a.pauseAllSuperTimers();
    assert.deepEqual(timers.map((timer) => timer.status), ["paused", "running"]);
    b.pauseAllSuperTimers();
    a.resumeAllSuperTimers();
    assert.deepEqual(timers.map((timer) => timer.status), ["running", "paused"]);
    assert.deepEqual([a.getActiveSuperTimerCount(), b.getActiveSuperTimerCount()], [1, 1]);
    timers.forEach((timer) => timer.clear());
    t.mock.timers.reset();
  }
});

test("the shared global pause is one hidden property, and a second script copy does not join it", (t) => {
  const { ctx } = loadTwice(t, sourceCode);
  const key = Symbol.for("SuperTimeout-JS shared pause");
  const { enumerable, writable, configurable, value } = Object.getOwnPropertyDescriptor(ctx, key);
  assert.deepEqual([enumerable, writable, configurable], [false, false, false]);
  assert.deepEqual(Object.keys(value), ["2"]);
  assert.equal(value[2].copies.size, 1);
});

test("SuperTimeout passes extra arguments to the callback, with this as the timer, also after restart", (t) => {
  const { SuperTimeout } = loadLibrary(t);
  const calls = [];
  const player = { name: "Ada" };
  const timer = new SuperTimeout(function (...args) {
    calls.push({ self: this, args });
  }, 100, player, 42);

  t.mock.timers.tick(100);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].self, timer);
  assert.equal(calls[0].args.length, 2);
  assert.equal(calls[0].args[0], player); // same object, like native setTimeout
  assert.equal(calls[0].args[1], 42);

  timer.restart();
  t.mock.timers.tick(40);
  timer.pause();
  timer.resume();
  t.mock.timers.tick(60);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].args, [player, 42]);
});

test("SuperInterval passes extra arguments on every tick, including the catch-up tick after resume", (t) => {
  const { SuperInterval } = loadLibrary(t);
  const seen = [];
  const iv = new SuperInterval(function (a, b) {
    seen.push([this === iv, a, b, arguments.length]);
  }, 100, "x", undefined);

  t.mock.timers.tick(100);
  t.mock.timers.tick(40);
  iv.pause();
  iv.resume();
  t.mock.timers.tick(60); // catch-up tick
  t.mock.timers.tick(100); // steady tick again
  iv.clear();

  assert.deepEqual(seen, [
    [true, "x", undefined, 2],
    [true, "x", undefined, 2],
    [true, "x", undefined, 2],
  ]);
});

test("callbacks get no arguments when none are given", (t) => {
  const { SuperTimeout, SuperInterval } = loadLibrary(t);
  const counts = [];
  new SuperTimeout(function () {
    counts.push(arguments.length);
  }, 100);
  const iv = new SuperInterval(function () {
    counts.push(arguments.length);
  }, 100);
  t.mock.timers.tick(100);
  iv.clear();
  assert.deepEqual(counts, [0, 0]);
});

test("constructor validation rejects invalid callbacks and delays", (t) => {
  const { SuperTimeout, SuperInterval } = loadLibrary(t);

  for (const badCb of [null, undefined, 123, "fn", {}]) {
    assert.throws(() => new SuperTimeout(badCb, 100), /valid callback function/);
    assert.throws(() => new SuperInterval(badCb, 100), /valid callback function/);
  }

  for (const badDelay of [NaN, Infinity, -Infinity, 0, -10, "100", 2147483648]) {
    assert.throws(() => new SuperTimeout(() => {}, badDelay));
    assert.throws(() => new SuperInterval(() => {}, badDelay));
  }

  const rounded = new SuperTimeout(() => {}, 10.2);
  assert.equal(rounded.delay, 11);
  rounded.clear();
});

test("SuperTimeout fires once after delay and delists itself", (t) => {
  const { SuperTimeout, getActiveSuperTimerCount, listOfAllTickingSuperTimers } = loadLibrary(t);
  let calls = 0;

  assert.equal(listOfAllTickingSuperTimers, undefined);

  const timer = new SuperTimeout(() => {
    calls += 1;
  }, 100);

  assert.equal(getActiveSuperTimerCount(), 1);
  t.mock.timers.tick(99);
  assert.equal(calls, 0);

  t.mock.timers.tick(1);
  assert.equal(calls, 1);
  assert.equal(timer.status, "completed");
  assert.equal(timer.remainingTime, 0);
  assert.equal(getActiveSuperTimerCount(), 0);

  t.mock.timers.tick(500);
  assert.equal(calls, 1);
});

test("SuperTimeout pause and resume use leftover time", (t) => {
  const { SuperTimeout } = loadLibrary(t);
  let calls = 0;

  const timer = new SuperTimeout(() => {
    calls += 1;
  }, 100);

  t.mock.timers.tick(40);
  timer.pause();
  assert.equal(timer.status, "paused");
  assert.equal(timer.remainingTime, 60);

  // Idempotent second pause
  timer.pause();
  assert.equal(timer.remainingTime, 60);

  t.mock.timers.tick(200);
  assert.equal(calls, 0);

  timer.resume();
  assert.equal(timer.status, "running");

  t.mock.timers.tick(59);
  assert.equal(calls, 0);

  t.mock.timers.tick(1);
  assert.equal(calls, 1);
  assert.equal(timer.status, "completed");
});

test("SuperTimeout remainingTime clamps to 0 when elapsed exceeds delay", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;

  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 50);

  // Simulate heavy throttling / GC pause before pause() runs: the monotonic clock moves on
  // while the native timer has not fired yet.
  const baseNow = ctx.performance.now;
  ctx.performance.now = () => baseNow() + 500;
  try {
    timer.pause();
  } finally {
    ctx.performance.now = baseNow;
  }

  assert.equal(timer.remainingTime, 0);
  assert.equal(timer.status, "paused");

  timer.resume();
  t.mock.timers.tick(0);
  assert.equal(calls, 1);
  assert.equal(timer.status, "completed");
});

test("SuperTimeout clear prevents firing and restart works after clear and complete", (t) => {
  const { SuperTimeout, getActiveSuperTimerCount } = loadLibrary(t);
  let calls = 0;

  const timer = new SuperTimeout(() => {
    calls += 1;
  }, 100);

  t.mock.timers.tick(50);
  timer.clear();
  assert.equal(timer.status, "cleared");
  assert.equal(timer.remainingTime, 0);
  assert.equal(getActiveSuperTimerCount(), 0);

  // Resume/pause on cleared timer are no-ops
  timer.resume();
  timer.pause();
  t.mock.timers.tick(200);
  assert.equal(calls, 0);

  // Restart after clear
  timer.restart();
  assert.equal(timer.status, "running");
  assert.equal(getActiveSuperTimerCount(), 1);

  t.mock.timers.tick(100);
  assert.equal(calls, 1);
  assert.equal(timer.status, "completed");
  assert.equal(getActiveSuperTimerCount(), 0);

  // Restart after complete
  timer.restart();
  assert.equal(timer.status, "running");
  assert.equal(getActiveSuperTimerCount(), 1);
  t.mock.timers.tick(100);
  assert.equal(calls, 2);
});

test("SuperTimeout restart inside completion callback remains pause-all controllable", (t) => {
  const { SuperTimeout, pauseAllSuperTimers, resumeAllSuperTimers, getActiveSuperTimerCount } =
    loadLibrary(t);
  let calls = 0;

  const timer = new SuperTimeout(function () {
    calls += 1;
    if (calls === 1) {
      this.restart();
    }
  }, 100);

  t.mock.timers.tick(100);
  assert.equal(calls, 1);
  assert.equal(timer.status, "running");
  assert.equal(getActiveSuperTimerCount(), 1);

  t.mock.timers.tick(30);
  pauseAllSuperTimers();
  assert.equal(timer.status, "paused");
  assert.equal(timer.remainingTime, 70);

  t.mock.timers.tick(200);
  assert.equal(calls, 1);

  resumeAllSuperTimers();
  t.mock.timers.tick(70);
  assert.equal(calls, 2);
  assert.equal(getActiveSuperTimerCount(), 0);
});

test("SuperTimeout throwing callback does not stay in the active registry", (t) => {
  const { SuperTimeout, getActiveSuperTimerCount } = loadLibrary(t);

  const timer = new SuperTimeout(() => {
    throw new Error("boom");
  }, 50);

  assert.throws(() => t.mock.timers.tick(50), /boom/);
  assert.equal(timer.status, "completed");
  assert.equal(getActiveSuperTimerCount(), 0);
});

test("SuperInterval keeps leftover to next tick, then full period, across two pause/resume cycles", (t) => {
  const { SuperInterval } = loadLibrary(t);
  const ticks = [];

  const iv = new SuperInterval(() => {
    ticks.push(Date.now());
  }, 100);

  // First pause at t=40 -> 60ms remaining
  t.mock.timers.tick(40);
  iv.pause();
  assert.equal(iv.remainingTime, 60);

  // Resume at t=140 -> catch-up timeout scheduled for 60ms
  t.mock.timers.tick(100);
  iv.resume();

  // Second pause at t=160 (20ms into catch-up) -> 40ms remaining
  t.mock.timers.tick(20);
  iv.pause();
  assert.equal(iv.remainingTime, 40);
  assert.equal(ticks.length, 0);

  // Resume at t=260 -> catch-up fires at t=300, then regular interval at t=400, t=500
  t.mock.timers.tick(100);
  iv.resume();
  t.mock.timers.tick(39);
  assert.equal(ticks.length, 0);

  t.mock.timers.tick(1);
  assert.equal(ticks.length, 1);

  t.mock.timers.tick(100);
  assert.equal(ticks.length, 2);

  t.mock.timers.tick(100);
  assert.equal(ticks.length, 3);
  iv.clear();
});

test("SuperInterval throwing callback keeps startTime accurate", (t) => {
  const { SuperInterval } = loadLibrary(t);
  let count = 0;

  const iv = new SuperInterval(() => {
    count += 1;
    if (count === 1 || count === 2) {
      throw new Error("tick error");
    }
  }, 100);

  // Regular interval tick throw updates startTime in finally
  assert.throws(() => t.mock.timers.tick(100), /tick error/);
  assert.equal(iv.status, "running");
  assert.equal(iv.remainingTime, 100);

  // Catch-up timeout throw on resume() still starts the regular interval and updates startTime
  iv.clear();
  let catchupCalls = 0;
  const iv2 = new SuperInterval(() => {
    catchupCalls += 1;
    if (catchupCalls === 1) {
      throw new Error("catchup error");
    }
  }, 100);

  t.mock.timers.tick(40);
  iv2.pause();
  iv2.resume();

  assert.throws(() => t.mock.timers.tick(60), /catchup error/);
  assert.equal(iv2.status, "running");
  assert.equal(iv2.remainingTime, 100);

  t.mock.timers.tick(25);
  iv2.pause();
  assert.equal(iv2.remainingTime, 75);
  iv2.clear();
});

test("SuperInterval re-entrancy inside resume catch-up callback respects pause, clear, and restart", (t) => {
  const { SuperInterval, getActiveSuperTimerCount } = loadLibrary(t);

  // 1. pause() inside catch-up
  let pausedCount = 0;
  const ivPause = new SuperInterval(function () {
    pausedCount += 1;
    this.pause();
  }, 100);
  t.mock.timers.tick(40);
  ivPause.pause();
  ivPause.resume();
  t.mock.timers.tick(60);
  assert.equal(pausedCount, 1);
  assert.equal(ivPause.status, "paused");
  t.mock.timers.tick(300);
  assert.equal(pausedCount, 1);
  ivPause.clear();

  // 2. clear() inside catch-up
  let clearedCount = 0;
  const ivClear = new SuperInterval(function () {
    clearedCount += 1;
    this.clear();
  }, 100);
  t.mock.timers.tick(40);
  ivClear.pause();
  ivClear.resume();
  t.mock.timers.tick(60);
  assert.equal(clearedCount, 1);
  assert.equal(ivClear.status, "cleared");
  assert.equal(getActiveSuperTimerCount(), 0);
  t.mock.timers.tick(300);
  assert.equal(clearedCount, 1);

  // 3. restart() inside catch-up
  let restartCount = 0;
  const ivRestart = new SuperInterval(function () {
    restartCount += 1;
    if (restartCount === 1) {
      this.restart();
    }
  }, 100);
  t.mock.timers.tick(40);
  ivRestart.pause();
  ivRestart.resume();
  t.mock.timers.tick(60);
  assert.equal(restartCount, 1);
  assert.equal(ivRestart.status, "running");

  // Only one interval should be ticking (1 tick per 100ms, not 2)
  t.mock.timers.tick(100);
  assert.equal(restartCount, 2);
  ivRestart.clear();
});

test("internal state and methods are private on instances", (t) => {
  const { SuperTimeout, SuperInterval } = loadLibrary(t);

  const timeout = new SuperTimeout(() => {}, 100);
  const interval = new SuperInterval(() => {}, 100);

  assert.deepEqual(Object.keys(timeout), []);
  assert.deepEqual(Object.keys(interval), []);
  assert.equal(timeout._start, undefined);
  assert.equal(timeout._set, undefined);
  assert.equal(timeout._reset, undefined);
  assert.equal(timeout._getLost, undefined);
  assert.equal(interval._start, undefined);
  assert.equal(interval instanceof SuperTimeout, false);

  timeout.clear();
  interval.clear();
});

test("pauseAllSuperTimers, resumeAllSuperTimers, and unpauseAllSuperTimers alias only affect live instances", (t) => {
  const {
    SuperTimeout,
    pauseAllSuperTimers,
    resumeAllSuperTimers,
    unpauseAllSuperTimers,
    getActiveSuperTimerCount,
  } = loadLibrary(t);

  let doneFired = 0;
  let clearedFired = 0;
  let liveFired = 0;

  const done = new SuperTimeout(() => {
    doneFired += 1;
  }, 50);
  const cleared = new SuperTimeout(() => {
    clearedFired += 1;
  }, 100);
  const live = new SuperTimeout(() => {
    liveFired += 1;
  }, 100);

  t.mock.timers.tick(50);
  assert.equal(doneFired, 1);
  cleared.clear();

  pauseAllSuperTimers();
  assert.equal(done.status, "completed");
  assert.equal(cleared.status, "cleared");
  assert.equal(live.status, "paused");

  // A timer created during the global pause is held too. Resume-all does not go through a
  // timer's public resume(), so replacing that method cannot change what resume-all does.
  const createdDuring = new SuperTimeout(() => {}, 200);
  assert.equal(createdDuring.status, "paused");
  createdDuring.resume = function () {
    this.clear();
  };
  unpauseAllSuperTimers();

  assert.equal(createdDuring.status, "running");
  assert.equal(live.status, "running");
  assert.equal(getActiveSuperTimerCount(), 2);
  createdDuring.clear();

  pauseAllSuperTimers();
  assert.equal(live.status, "paused");
  resumeAllSuperTimers();
  assert.equal(live.status, "running");

  t.mock.timers.tick(50);
  assert.equal(liveFired, 1);
  assert.equal(clearedFired, 0);
});

test("pausing an already-paused timer is harmless for timeouts and intervals", (t) => {
  const { SuperTimeout, SuperInterval, pauseAllSuperTimers, resumeAllSuperTimers, getActiveSuperTimerCount } =
    loadLibrary(t);

  let timeoutCalls = 0;
  const timeout = new SuperTimeout(() => {
    timeoutCalls += 1;
  }, 100);

  t.mock.timers.tick(30);
  timeout.pause();
  assert.equal(timeout.remainingTime, 70);

  // Time passing between repeated pauses must not eat into the saved leftover.
  t.mock.timers.tick(50);
  timeout.pause();
  pauseAllSuperTimers();
  assert.equal(timeout.status, "paused");
  assert.equal(timeout.remainingTime, 70);
  assert.equal(getActiveSuperTimerCount(), 1);

  // resume() releases only the timer's own hold; the global pause still holds it.
  assert.equal(timeout.resume(), true);
  assert.equal(timeout.resume(), false);
  assert.equal(timeout.status, "paused");
  // Ending the global pause, twice, must not schedule a second native timer.
  resumeAllSuperTimers();
  resumeAllSuperTimers();
  t.mock.timers.tick(69);
  assert.equal(timeoutCalls, 0);
  t.mock.timers.tick(1);
  assert.equal(timeoutCalls, 1);
  t.mock.timers.tick(500);
  assert.equal(timeoutCalls, 1);

  let ticks = 0;
  const interval = new SuperInterval(() => {
    ticks += 1;
  }, 100);

  t.mock.timers.tick(40);
  interval.pause();
  t.mock.timers.tick(100);
  interval.pause();
  pauseAllSuperTimers();
  assert.equal(interval.status, "paused");
  assert.equal(interval.remainingTime, 60);

  // Catch-up tick at the leftover, then one tick per period.
  interval.resume();
  assert.equal(interval.status, "paused"); // still held by the global pause
  resumeAllSuperTimers();
  t.mock.timers.tick(60);
  assert.equal(ticks, 1);

  // Double pause during the steady interval phase.
  t.mock.timers.tick(30);
  interval.pause();
  t.mock.timers.tick(50);
  interval.pause();
  assert.equal(interval.remainingTime, 70);

  interval.resume();
  t.mock.timers.tick(69);
  assert.equal(ticks, 1);
  t.mock.timers.tick(1);
  assert.equal(ticks, 2);
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  t.mock.timers.tick(100);
  assert.equal(ticks, 4);
  interval.clear();
  assert.equal(getActiveSuperTimerCount(), 0);
});

test("SuperInterval remainingTime after a slow callback counts from when the tick started", (t) => {
  const { SuperInterval } = loadLibrary(t);
  // Like native setInterval (measured in Node, Chrome, Edge, Firefox), the next tick is due
  // `delay` ms after the previous tick started, however long its callback ran.
  let slowFor = 0;
  let ticks = 0;
  const iv = new SuperInterval(() => {
    ticks += 1;
    const ms = slowFor;
    slowFor = 0;
    t.mock.timers.setTime(Date.now() + ms); // the callback "runs" for ms milliseconds
  }, 100);

  // Without pausing: an 80 ms callback leaves 20 ms until the next tick.
  slowFor = 80;
  t.mock.timers.tick(100);
  assert.equal(ticks, 1);
  assert.equal(iv.remainingTime, 20);
  t.mock.timers.tick(19);
  assert.equal(ticks, 1);
  t.mock.timers.tick(1);
  assert.equal(ticks, 2);

  // Pausing right after a slow tick keeps the real 20 ms, so resume does not push the tick back.
  slowFor = 80;
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  iv.pause();
  assert.equal(iv.remainingTime, 20);
  t.mock.timers.tick(500);
  iv.resume();
  t.mock.timers.tick(19);
  assert.equal(ticks, 3);
  t.mock.timers.tick(1);
  assert.equal(ticks, 4);
  iv.clear();
});

test("remainingTime getter updates live while running and freezes while paused", (t) => {
  const { SuperTimeout, SuperInterval } = loadLibrary(t);

  const timeout = new SuperTimeout(() => {}, 100);
  assert.equal(timeout.remainingTime, 100);
  t.mock.timers.tick(35);
  assert.equal(timeout.remainingTime, 65);
  timeout.pause();
  t.mock.timers.tick(200);
  assert.equal(timeout.remainingTime, 65);
  timeout.resume();
  t.mock.timers.tick(15);
  assert.equal(timeout.remainingTime, 50);
  timeout.clear();
  assert.equal(timeout.remainingTime, 0);

  const interval = new SuperInterval(() => {}, 100);
  t.mock.timers.tick(40);
  assert.equal(interval.remainingTime, 60);
  interval.pause();
  t.mock.timers.tick(100);
  assert.equal(interval.remainingTime, 60);
  interval.resume();
  t.mock.timers.tick(20);
  assert.equal(interval.remainingTime, 40);
  t.mock.timers.tick(40); // catch-up fires at 60ms
  assert.equal(interval.remainingTime, 100);
  t.mock.timers.tick(10);
  assert.equal(interval.remainingTime, 90);
  interval.clear();
  assert.equal(interval.remainingTime, 0);
});

test("changing the system clock does not change remainingTime or the paused leftover", (t) => {
  const ctx = loadLibrary(t);
  const HOUR = 3600000;
  let timeoutCalls = 0;
  let ticks = 0;
  const timeout = new ctx.SuperTimeout(() => {
    timeoutCalls += 1;
  }, 100);
  const interval = new ctx.SuperInterval(() => {
    ticks += 1;
  }, 100);

  t.mock.timers.tick(40);
  for (const offset of [HOUR, -HOUR]) {
    withWallClockOffset(ctx, offset, () => {
      assert.equal(timeout.remainingTime, 60);
      assert.equal(interval.remainingTime, 60);
    });
  }

  // Pause while the clock is an hour ahead, resume while it is an hour behind.
  withWallClockOffset(ctx, HOUR, () => {
    timeout.pause();
    interval.pause();
  });
  assert.equal(timeout.remainingTime, 60);
  assert.equal(interval.remainingTime, 60);
  t.mock.timers.tick(500);
  withWallClockOffset(ctx, -HOUR, () => {
    timeout.resume();
    interval.resume();
    t.mock.timers.tick(20);
    assert.equal(timeout.remainingTime, 40);
    assert.equal(interval.remainingTime, 40);
  });

  t.mock.timers.tick(39);
  assert.equal(timeoutCalls, 0);
  assert.equal(ticks, 0);
  t.mock.timers.tick(1);
  assert.equal(timeoutCalls, 1);
  assert.equal(ticks, 1);

  // A clock jump during the steady interval phase does not move the next tick either.
  t.mock.timers.tick(30);
  withWallClockOffset(ctx, HOUR, () => {
    assert.equal(interval.remainingTime, 70);
  });
  interval.clear();
});

test("remainingTime stays a whole number when the clock reports fractions of a millisecond", (t) => {
  const ctx = loadLibrary(t);
  let fraction = 0.25;
  ctx.performance.now = () => ctx.mockedNow() + fraction;
  let calls = 0;
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);

  t.mock.timers.tick(40);
  fraction = 0.75; // 40.5 ms elapsed, 59.5 ms left
  assert.equal(timer.remainingTime, 60);
  timer.pause();
  assert.equal(timer.remainingTime, 60);

  timer.resume();
  fraction = 0.5;
  t.mock.timers.tick(30); // 29.75 ms into the resumed run, 30.25 ms left
  assert.equal(timer.remainingTime, 31);
  t.mock.timers.tick(30);
  assert.equal(calls, 1);
});

test("without performance.now the library falls back to Date.now", (t) => {
  for (const performance of ["none", {}]) {
    const ctx = loadLibrary(t, { performance });
    let calls = 0;
    const timer = new ctx.SuperTimeout(() => {
      calls += 1;
    }, 100);
    t.mock.timers.tick(40);
    assert.equal(timer.remainingTime, 60);
    timer.pause();
    t.mock.timers.tick(200);
    assert.equal(timer.remainingTime, 60);
    timer.resume();
    t.mock.timers.tick(60);
    assert.equal(calls, 1);
    t.mock.timers.reset();
  }
});

test("createStopped makes an idle timer that pause-all, resume-all, pause, and resume leave alone", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  let calls = 0;
  const timer = ctx.SuperTimeout.createStopped(() => {
    calls += 1;
  }, 100);

  assert.equal(timer instanceof ctx.SuperTimeout, true);
  assert.equal(timer.status, "idle");
  assert.equal(timer.remainingTime, 100);
  assert.equal(timer.isPaused, false);
  assert.equal(ctx.getActiveSuperTimerCount(), 0);

  ctx.pauseAllSuperTimers();
  ctx.resumeAllSuperTimers();
  assert.equal(timer.pause(), false);
  assert.equal(timer.resume(), false);
  t.mock.timers.tick(1000);
  assert.equal(timer.status, "idle");
  assert.equal(timer.remainingTime, 100);
  assert.equal(calls, 0);
  assert.deepEqual(warnings, []);
});

test("start() runs a stopped timer for its full delay, with extra arguments and this as the timer", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  const calls = [];
  const timer = ctx.SuperTimeout.createStopped(function (...args) {
    calls.push({ self: this, args });
  }, 100, "a", 2);

  t.mock.timers.tick(500);
  assert.equal(timer.start(), true);
  assert.equal(timer.status, "running");
  assert.equal(ctx.getActiveSuperTimerCount(), 1);

  // A second start() on a timer that start() started is ignored without a warning.
  assert.equal(timer.start(), false);
  t.mock.timers.tick(40);
  ctx.pauseAllSuperTimers();
  assert.equal(timer.start(), false);
  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(59);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].self, timer);
  assert.deepEqual(calls[0].args, ["a", 2]);
  assert.equal(timer.status, "completed");
  assert.deepEqual(warnings, []);
});

test("SuperInterval.createStopped ticks only after start()", (t) => {
  const ctx = loadLibrary(t);
  let ticks = 0;
  const iv = ctx.SuperInterval.createStopped(() => {
    ticks += 1;
  }, 100);
  assert.equal(iv instanceof ctx.SuperInterval, true);
  assert.equal(iv.status, "idle");
  t.mock.timers.tick(300);
  assert.equal(ticks, 0);

  assert.equal(iv.start(), true);
  t.mock.timers.tick(99);
  assert.equal(ticks, 0);
  t.mock.timers.tick(1);
  assert.equal(ticks, 1);
  tickPeriods(t, 100, 2);
  assert.equal(ticks, 3);
  iv.clear();
});

test("clear() and restart() work on a stopped timer", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const cleared = ctx.SuperTimeout.createStopped(() => {
    calls += 1;
  }, 100);
  cleared.clear();
  assert.equal(cleared.status, "cleared");
  assert.equal(cleared.remainingTime, 0);

  const restarted = ctx.SuperTimeout.createStopped(() => {
    calls += 1;
  }, 100);
  restarted.restart();
  assert.equal(restarted.status, "running");
  assert.equal(ctx.getActiveSuperTimerCount(), 1);
  t.mock.timers.tick(100);
  assert.equal(calls, 1);
});

test("createStopped validates like the constructor, and a failed call does not stop the next new timer", (t) => {
  const ctx = loadLibrary(t);
  assert.throws(() => ctx.SuperTimeout.createStopped(null, 100), /valid callback function/);
  assert.throws(() => ctx.SuperInterval.createStopped(() => {}, NaN), /finite number/);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  assert.equal(timer.status, "running");
  timer.clear();
});

test("pause() and resume() return whether they did something, and never warn", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  for (const Timer of [ctx.SuperTimeout, ctx.SuperInterval]) {
    const timer = new Timer(() => {}, 100);
    assert.equal(timer.resume(), false);
    assert.equal(timer.pause(), true);
    assert.equal(timer.pause(), false);
    assert.equal(timer.resume(), true);
    assert.equal(timer.resume(), false);
    timer.clear();
    assert.equal(timer.pause(), false);
    assert.equal(timer.resume(), false);
    assert.equal(timer.clear(), undefined);
    assert.equal(timer.restart(), undefined);
    timer.clear();
  }
  // pause() and resume() never warn, so pause-all and resume-all stay quiet.
  assert.deepEqual(warnings, []);
});

test("start() on a timer that new already started warns once and points to createStopped", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  const timer = new ctx.SuperTimeout(() => {}, 100);

  assert.equal(timer.start(), false);
  assert.equal(timer.status, "running");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /SuperTimeout\.start\(\) was ignored/);
  assert.match(warnings[0], /new already started this timer, and it is running/);
  assert.match(warnings[0], /SuperTimeout\.createStopped\(\)/);

  timer.pause();
  assert.equal(timer.start(), false);
  assert.equal(warnings.length, 1); // at most once per timer

  const iv = new ctx.SuperInterval(() => {}, 100);
  iv.pause();
  assert.equal(iv.start(), false);
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /SuperInterval\.start\(\) was ignored/);
  assert.match(warnings[1], /it is paused by its own pause\(\) \(resume\(\) releases its own pause\)/);
  assert.match(warnings[1], /SuperInterval\.createStopped\(\)/);
  iv.clear();
  timer.clear();
});

test("start() on a completed or cleared timer warns and points to restart()", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);

  const completed = ctx.SuperTimeout.createStopped(() => {}, 100);
  completed.start();
  t.mock.timers.tick(100);
  assert.equal(completed.start(), false);
  assert.equal(completed.status, "completed");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /has completed/);
  assert.match(warnings[0], /restart\(\)/);

  const cleared = new ctx.SuperInterval(() => {}, 100);
  cleared.clear();
  assert.equal(cleared.start(), false);
  assert.equal(warnings.length, 2);
  assert.match(warnings[1], /has been cleared/);
});

test("after restart() a repeated start() is not treated as a mistake", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  timer.restart();
  assert.equal(timer.start(), false);
  assert.deepEqual(warnings, []);
  timer.clear();
});

test("start() warnings do not throw when console or console.warn is missing", (t) => {
  for (const consoleValue of [undefined, {}]) {
    const ctx = loadLibrary(t);
    ctx.console = consoleValue;
    const timer = new ctx.SuperTimeout(() => {}, 100);
    assert.doesNotThrow(() => timer.start());
    timer.clear();
    t.mock.timers.reset();
  }
});

test("createStopped works when taken off its class", (t) => {
  const ctx = loadLibrary(t);
  const { createStopped } = ctx.SuperInterval;
  const iv = createStopped(() => {}, 100);
  assert.equal(iv instanceof ctx.SuperInterval, true);
  assert.equal(iv.status, "idle");
  const timeout = ctx.SuperTimeout.createStopped.call(undefined, () => {}, 100);
  assert.equal(timeout instanceof ctx.SuperTimeout, true);
});

// [self, global, number of groups] from getPausedBy(), as a plain array in this realm.
function holds(timer) {
  const by = timer.getPausedBy();
  return [by.self, by.global, by.groups.length];
}

test("a timer's own pause survives resumeAllSuperTimers()", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);

  t.mock.timers.tick(30);
  assert.equal(timer.pause(), true);
  ctx.pauseAllSuperTimers();
  assert.deepEqual(holds(timer), [true, true, 0]);
  ctx.resumeAllSuperTimers();
  assert.equal(timer.status, "paused");
  assert.deepEqual(holds(timer), [true, false, 0]);
  t.mock.timers.tick(500);
  assert.equal(calls, 0);

  assert.equal(timer.resume(), true);
  t.mock.timers.tick(69);
  assert.equal(calls, 0);
  t.mock.timers.tick(1);
  assert.equal(calls, 1);
});

test("a plain resume() does not cancel the global pause, and pause() adds the timer's own hold", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);

  t.mock.timers.tick(40);
  ctx.pauseAllSuperTimers();
  assert.equal(timer.status, "paused");
  assert.deepEqual(holds(timer), [false, true, 0]);
  assert.equal(timer.resume(), false);
  assert.equal(timer.status, "paused");

  assert.equal(timer.pause(), true);
  assert.equal(timer.pause(), false);
  assert.deepEqual(holds(timer), [true, true, 0]);
  ctx.resumeAllSuperTimers();
  assert.equal(timer.status, "paused");
  t.mock.timers.tick(500);
  assert.equal(calls, 0);

  assert.equal(timer.resume(), true);
  assert.equal(timer.remainingTime, 60);
  t.mock.timers.tick(60);
  assert.equal(calls, 1);
});

test("timers created, started, or restarted during a global pause start paused", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  const fired = [];
  const done = new ctx.SuperTimeout(() => fired.push("done"), 50);
  t.mock.timers.tick(50);
  const stopped = ctx.SuperTimeout.createStopped(() => fired.push("stopped"), 100);

  ctx.pauseAllSuperTimers();
  const fresh = new ctx.SuperTimeout(() => fired.push("fresh"), 100);
  const iv = new ctx.SuperInterval(() => fired.push("iv"), 100);
  assert.equal(stopped.start(), true);
  done.restart();
  for (const timer of [fresh, iv, stopped, done]) {
    assert.equal(timer.status, "paused");
    assert.deepEqual(holds(timer), [false, true, 0]);
  }
  assert.equal(fresh.remainingTime, 100);
  assert.equal(done.remainingTime, 50);
  assert.equal(ctx.getActiveSuperTimerCount(), 4);
  t.mock.timers.tick(1000);
  assert.deepEqual(fired, ["done"]);

  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(50);
  assert.deepEqual(fired, ["done", "done"]);
  t.mock.timers.tick(50);
  assert.deepEqual(fired.slice(2).sort(), ["fresh", "iv", "stopped"]);
  t.mock.timers.tick(100);
  assert.equal(fired.filter((f) => f === "iv").length, 2);
  iv.clear();
  assert.deepEqual(warnings, []);
});

test("resume({ ignoreGlobalPause: true }) runs a timer through the current global pause only", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);

  ctx.pauseAllSuperTimers();
  assert.equal(timer.resume({ ignoreGlobalPause: true }), true);
  assert.equal(timer.status, "running");
  assert.deepEqual(holds(timer), [false, false, 0]);
  assert.equal(timer.resume({ ignoreGlobalPause: true }), false); // nothing left to change

  // Calling pause-all again during the same global pause changes nothing.
  ctx.pauseAllSuperTimers();
  assert.equal(timer.status, "running");

  // The exception lasts through pause(), a plain resume(), and restart() during the same global pause.
  t.mock.timers.tick(30);
  assert.equal(timer.pause(), true);
  assert.deepEqual(holds(timer), [true, false, 0]);
  assert.equal(timer.resume(), true);
  assert.equal(timer.status, "running");
  timer.restart();
  assert.equal(timer.status, "running");
  t.mock.timers.tick(100);
  assert.equal(calls, 1);
  timer.restart();
  assert.equal(timer.status, "running");

  // It ends with the global pause: the next global pause holds the timer again.
  ctx.resumeAllSuperTimers();
  assert.equal(timer.status, "running");
  ctx.pauseAllSuperTimers();
  assert.equal(timer.status, "paused");
  assert.deepEqual(holds(timer), [false, true, 0]);
  t.mock.timers.tick(500);
  assert.equal(calls, 1);
  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(100);
  assert.equal(calls, 2);
});

test("resume({ ignoreGlobalPause: true }) releases the timer's own hold too", (t) => {
  const ctx = loadLibrary(t);
  const timer = new ctx.SuperInterval(() => {}, 100);
  timer.pause();
  ctx.pauseAllSuperTimers();
  assert.deepEqual(holds(timer), [true, true, 0]);
  assert.equal(timer.resume({ ignoreGlobalPause: true }), true);
  assert.equal(timer.status, "running");
  assert.deepEqual(holds(timer), [false, false, 0]);
  timer.clear();
});

test("without a global pause, resume({ ignoreGlobalPause: true }) acts like resume() and carries nothing over", (t) => {
  const ctx = loadLibrary(t);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  assert.equal(timer.resume({ ignoreGlobalPause: true }), false);
  assert.equal(timer.resume({ ignoreGlobalPause: false }), false);
  timer.pause();
  assert.equal(timer.resume({ ignoreGlobalPause: true }), true);
  assert.equal(timer.status, "running");

  ctx.pauseAllSuperTimers();
  assert.equal(timer.status, "paused");
  assert.deepEqual(holds(timer), [false, true, 0]);
  timer.clear();
  ctx.resumeAllSuperTimers();
});

test("resume() rejects bad options in every state, and does nothing to idle timers", (t) => {
  const ctx = loadLibrary(t);
  const running = new ctx.SuperTimeout(() => {}, 100);
  const idle = ctx.SuperTimeout.createStopped(() => {}, 100);
  const cleared = new ctx.SuperInterval(() => {}, 100);
  cleared.clear();
  for (const timer of [running, idle, cleared]) {
    for (const bad of [null, 5, "yes", true, [], { ignoreGlobalpause: true }, { ignoreGlobalPause: "yes" }, { ignoreGlobalPause: 1 }, { ignoreGlobalPause: undefined }, { ignoreGlobalPause: true, extra: 1 }]) {
      assert.throws(() => timer.resume(bad), /resume\(\)/, JSON.stringify(bad));
    }
  }
  ctx.pauseAllSuperTimers();
  assert.equal(idle.resume({ ignoreGlobalPause: true }), false);
  assert.equal(idle.status, "idle");
  assert.equal(cleared.resume({ ignoreGlobalPause: true }), false);
  ctx.resumeAllSuperTimers();
  running.clear();
});

test("getPausedBy() returns a new frozen snapshot that cannot change the timer", (t) => {
  const ctx = loadLibrary(t);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  ctx.pauseAllSuperTimers();
  const a = timer.getPausedBy();
  const b = timer.getPausedBy();
  assert.notEqual(a, b);
  assert.equal(Object.isFrozen(a), true);
  assert.equal(Object.isFrozen(a.groups), true);
  assert.equal(Array.isArray(a.groups), true);
  assert.deepEqual(Object.keys(a), ["self", "global", "groups"]);
  assert.throws(() => {
    a.global = false;
  });
  assert.throws(() => {
    a.groups.push("x");
  });
  assert.equal(timer.status, "paused");
  assert.deepEqual(holds(timer), [false, true, 0]);
  ctx.resumeAllSuperTimers();
  assert.deepEqual(holds(timer), [false, false, 0]);

  // Nothing holds idle, completed, or cleared timers, even during a global pause.
  const idle = ctx.SuperTimeout.createStopped(() => {}, 100);
  t.mock.timers.tick(100);
  const cleared = new ctx.SuperTimeout(() => {}, 100);
  cleared.clear();
  ctx.pauseAllSuperTimers();
  for (const other of [idle, timer, cleared]) {
    assert.deepEqual(holds(other), [false, false, 0]);
  }
  ctx.resumeAllSuperTimers();
});

test("pause-all called from a timeout callback holds the other timers and new ones", (t) => {
  const ctx = loadLibrary(t);
  let otherCalls = 0;
  let late;
  const other = new ctx.SuperTimeout(() => {
    otherCalls += 1;
  }, 100);
  new ctx.SuperTimeout(() => {
    ctx.pauseAllSuperTimers();
    late = new ctx.SuperTimeout(() => {
      otherCalls += 1;
    }, 10);
  }, 50);

  t.mock.timers.tick(50);
  assert.equal(other.status, "paused");
  assert.equal(late.status, "paused");
  t.mock.timers.tick(500);
  assert.equal(otherCalls, 0);
  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(50);
  assert.equal(otherCalls, 2);
});

test("restart() and clear() drop the timer's own pause, and the exception survives clear() then restart()", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);
  timer.pause();
  timer.restart();
  assert.equal(timer.status, "running");
  assert.deepEqual(holds(timer), [false, false, 0]);
  timer.pause();
  timer.clear();
  timer.restart();
  assert.equal(timer.status, "running");

  ctx.pauseAllSuperTimers();
  timer.resume({ ignoreGlobalPause: true });
  timer.clear();
  timer.restart();
  assert.equal(timer.status, "running"); // still exempt during the same global pause
  t.mock.timers.tick(100);
  assert.equal(calls, 1);
  ctx.resumeAllSuperTimers();
});

test("start() on a new timer held by the global pause says what holds it and what releases it", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  ctx.pauseAllSuperTimers();
  const held = new ctx.SuperTimeout(() => {}, 100);
  assert.equal(held.start(), false);
  assert.match(warnings[0], /^SuperTimeout\.start\(\) was ignored: new already started this timer, and it is paused by the global pause \(resumeAllSuperTimers\(\) ends the global pause\)\. Use SuperTimeout\.createStopped\(\)/);
  assert.doesNotMatch(warnings[0], /own pause/);

  const both = new ctx.SuperInterval(() => {}, 100);
  both.pause();
  both.start();
  assert.match(warnings[1], /paused by its own pause\(\) and the global pause \(resume\(\) releases its own pause; resumeAllSuperTimers\(\) ends the global pause\)/);
  assert.equal(warnings.length, 2);
  ctx.resumeAllSuperTimers();
  held.clear();
  both.clear();
});

test("inside a regular interval tick, remainingTime is a full period, and pause() keeps it", (t) => {
  const ctx = loadLibrary(t);
  let ticks = 0;
  let inside;
  const iv = new ctx.SuperInterval(function () {
    ticks += 1;
    if (ticks === 1) {
      inside = this.remainingTime;
      this.pause();
    }
  }, 100);

  t.mock.timers.tick(100);
  assert.equal(ticks, 1);
  assert.equal(inside, 100); // the next tick is a full period away
  assert.equal(iv.status, "paused");
  assert.equal(iv.remainingTime, 100);

  t.mock.timers.tick(500);
  iv.resume();
  t.mock.timers.tick(99);
  assert.equal(ticks, 1); // no early tick right after resume()
  t.mock.timers.tick(1);
  assert.equal(ticks, 2);
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  iv.clear();
});

test("pauseAllSuperTimers() inside a regular interval tick keeps a full period for the next tick", (t) => {
  const ctx = loadLibrary(t);
  let ticks = 0;
  const iv = new ctx.SuperInterval(() => {
    ticks += 1;
    if (ticks === 1) {
      ctx.pauseAllSuperTimers();
    }
  }, 100);

  t.mock.timers.tick(100);
  assert.equal(iv.status, "paused");
  assert.equal(iv.remainingTime, 100);

  t.mock.timers.tick(500);
  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(99);
  assert.equal(ticks, 1);
  t.mock.timers.tick(1);
  assert.equal(ticks, 2);
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  iv.clear();
});

test("inside the catch-up tick after resume(), remainingTime is a full period, and pause() keeps it", (t) => {
  const ctx = loadLibrary(t);
  let ticks = 0;
  let inside;
  const iv = new ctx.SuperInterval(function () {
    ticks += 1;
    if (ticks === 1) {
      inside = this.remainingTime;
      this.pause();
    }
  }, 100);

  t.mock.timers.tick(40);
  iv.pause();
  iv.resume();
  t.mock.timers.tick(60); // the catch-up tick
  assert.equal(ticks, 1);
  assert.equal(inside, 100);
  assert.equal(iv.status, "paused");
  assert.equal(iv.remainingTime, 100);

  t.mock.timers.tick(500);
  iv.resume();
  t.mock.timers.tick(99);
  assert.equal(ticks, 1);
  t.mock.timers.tick(1);
  assert.equal(ticks, 2);
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  iv.clear();
});

test("a slow catch-up callback does not shift the ticks after it", (t) => {
  const ctx = loadLibrary(t);
  let ticks = 0;
  const iv = new ctx.SuperInterval(() => {
    ticks += 1;
    if (ticks === 1) {
      t.mock.timers.setTime(Date.now() + 30); // the catch-up callback "runs" for 30 ms
    }
  }, 100);

  t.mock.timers.tick(40);
  iv.pause();
  iv.resume();
  t.mock.timers.tick(60); // the catch-up tick begins here and its callback returns 30 ms later
  assert.equal(ticks, 1);
  assert.equal(iv.remainingTime, 70); // the period started when the catch-up tick began
  t.mock.timers.tick(69);
  assert.equal(ticks, 1);
  t.mock.timers.tick(1);
  assert.equal(ticks, 2); // 100 ms after the catch-up tick began, not after its callback returned
  t.mock.timers.tick(100);
  assert.equal(ticks, 3);
  iv.clear();
});

test("an interval tick up to 50 ms late is caught up, so the schedule stays put", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  let inside;
  const iv = new ctx.SuperInterval(function () {
    tickTimes.push(Date.now());
    if (tickTimes.length === 1) {
      inside = this.remainingTime;
    }
  }, 100);

  runLate(t, 100, 49);
  assert.deepEqual(tickTimes, [149]);
  assert.equal(inside, 51); // the next tick is still due at 200
  t.mock.timers.tick(50);
  assert.deepEqual(tickTimes, [149]);
  t.mock.timers.tick(1);
  assert.deepEqual(tickTimes, [149, 200]);
  t.mock.timers.tick(100);
  assert.deepEqual(tickTimes, [149, 200, 300]);
  iv.clear();
});

test("an interval tick more than 50 ms late makes up 50 ms, and the rest pushes later ticks back", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  let inside;
  const iv = new ctx.SuperInterval(function () {
    tickTimes.push(Date.now());
    if (tickTimes.length === 1) {
      inside = this.remainingTime;
    }
  }, 100);

  runLate(t, 100, 51);
  assert.deepEqual(tickTimes, [151]);
  assert.equal(inside, 50); // due at 201: later ticks move back by the 1 ms beyond the tolerance
  t.mock.timers.tick(49);
  assert.deepEqual(tickTimes, [151]);
  t.mock.timers.tick(1);
  assert.deepEqual(tickTimes, [151, 201]);
  t.mock.timers.tick(100);
  assert.deepEqual(tickTimes, [151, 201, 301]);
  iv.clear();
});

test("at short delays the late-tick tolerance is half the delay", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  const iv = new ctx.SuperInterval(() => tickTimes.push(Date.now()), 40); // tolerance 20 ms

  runLate(t, 40, 20); // caught up: the next tick stays due at 80
  t.mock.timers.tick(20);
  assert.deepEqual(tickTimes, [60, 80]);

  runLate(t, 40, 21); // makes up 20 ms: the next tick is due at 161, not 160
  t.mock.timers.tick(19);
  assert.deepEqual(tickTimes, [60, 80, 141]);
  t.mock.timers.tick(1);
  assert.deepEqual(tickTimes, [60, 80, 141, 161]);
  iv.clear();
});

test("small lateness on every tick does not add up", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  const iv = new ctx.SuperInterval(() => tickTimes.push(Date.now()), 100);

  runLate(t, 100, 15);
  for (let i = 0; i < 9; i += 1) {
    runLate(t, 85, 15); // each tick is 15 ms late against the original schedule
  }
  assert.deepEqual(tickTimes, [115, 215, 315, 415, 515, 615, 715, 815, 915, 1015]);
  iv.clear();
});

test("a slow interval callback pushes later ticks back, and a very late tick fires only once", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  const iv = new ctx.SuperInterval(() => {
    tickTimes.push(Date.now());
    if (tickTimes.length === 1) {
      t.mock.timers.setTime(Date.now() + 250); // the callback "runs" for 250 ms
    }
  }, 100);

  t.mock.timers.tick(100); // tick 1 at 100; its callback returns at 350, after tick 2 was due
  t.mock.timers.tick(0);
  assert.deepEqual(tickTimes, [100, 350]); // tick 2 runs 150 ms late, once
  t.mock.timers.tick(49);
  assert.deepEqual(tickTimes, [100, 350]);
  t.mock.timers.tick(1);
  assert.deepEqual(tickTimes, [100, 350, 400]); // 50 ms made up, 100 ms pushed back

  runLate(t, 100, 10000); // e.g. the computer slept
  assert.equal(tickTimes.length, 4);
  t.mock.timers.tick(49);
  assert.equal(tickTimes.length, 4); // no burst of missed ticks
  t.mock.timers.tick(1);
  assert.equal(tickTimes.length, 5);
  t.mock.timers.tick(99);
  assert.equal(tickTimes.length, 5); // back to the full delay
  t.mock.timers.tick(1);
  assert.equal(tickTimes.length, 6);
  iv.clear();
});

// Runs the library on its own virtual clock, where wakeAt(dueMs) says when the "browser" really
// runs a timeout that is due at dueMs.
function loadOnClock(wakeAt, startMs = 0) {
  let clock = startMs;
  let lastId = 0;
  const pending = new Map();
  const ctx = {
    performance: { now: () => clock },
    setTimeout(fn, ms) {
      lastId += 1;
      pending.set(lastId, { fn, dueMs: clock + ms, waitMs: ms });
      return lastId;
    },
    clearTimeout: (id) => pending.delete(id),
  };
  vm.runInNewContext(sourceCode, ctx);
  return {
    ctx,
    now: () => clock,
    waits: () => [...pending.values()].map((timeout) => timeout.waitMs),
    advance: (ms) => (clock += ms),
    runNext() {
      const [id, next] = [...pending].sort((a, b) => a[1].dueMs - b[1].dueMs)[0];
      pending.delete(id);
      clock = Math.max(clock, wakeAt(next.dueMs));
      next.fn();
    },
  };
}

// Repeatable values in [0, 1).
function seededRandom(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test("the wait after a late tick is the delay minus the lateness, made up by at most min(50 ms, delay / 2)", () => {
  for (const [delay, lateMs, wait] of [
    [100, 0, 100], [100, 49, 51], [100, 50, 50], [100, 51, 50], [100, 10000, 50],
    [40, 19, 21], [40, 20, 20], [40, 21, 20],
    [1500, 49, 1451], [1500, 50, 1450], [1500, 51, 1450],
    [1000, -1, 1001], // a tick that runs early keeps its place too
    [2147483647, -5, 2147483647], [2147483647, 9000, 2147483597], // never above the native limit
  ]) {
    const clock = loadOnClock((dueMs) => dueMs + lateMs);
    new clock.ctx.SuperInterval(() => {}, delay);
    clock.runNext();
    assert.deepEqual(clock.waits(), [wait], `delay ${delay}, ${lateMs} ms late`);
  }
});

test("remainingTime never exceeds the delay after an early tick, and pausing there keeps the delay", () => {
  for (const earlyMs of [0.3, 1, 10]) {
    const clock = loadOnClock((dueMs) => dueMs - earlyMs);
    const read = [];
    const iv = new clock.ctx.SuperInterval(function () {
      read.push(this.remainingTime);
      this.pause();
      read.push(this.remainingTime);
    }, 1000);
    clock.runNext();
    assert.equal(clock.now(), 1000 - earlyMs);
    assert.deepEqual(read, [1000, 1000], earlyMs + " ms early");
    iv.resume();
    assert.deepEqual(clock.waits(), [1000], earlyMs + " ms early");
  }
});

test("in a hidden tab that wakes timers once a second or once a minute, an interval misses no wake-up", () => {
  for (const [delay, beatMs] of [[1000, 1000], [2000, 1000], [5000, 1000], [60000, 60000], [1000, 60000]]) {
    for (let phase = 0; phase < 10; phase += 1) {
      const random = seededRandom(100 + phase);
      const wakeAt = (dueMs) => Math.ceil(dueMs / beatMs) * beatMs + random() * 45;
      const clock = loadOnClock(wakeAt, 7 + (phase * beatMs) / 10);
      const wakeUps = [];
      new clock.ctx.SuperInterval(() => wakeUps.push(Math.floor(clock.now() / beatMs)), delay);
      for (let i = 0; i < 50; i += 1) {
        clock.runNext();
      }
      const every = Math.max(1, delay / beatMs);
      const steps = new Set(wakeUps.slice(1).map((wakeUp, i) => wakeUp - wakeUps[i]));
      assert.deepEqual([...steps].filter((step) => step !== every), [], `delay ${delay}, beat ${beatMs}, phase ${phase}`);
    }
  }
});

test("a wake-up more than 50 ms past the browser's beat costs one beat, then the interval recovers", () => {
  const clock = loadOnClock((dueMs) => {
    const beat = Math.ceil(dueMs / 1000);
    return beat * 1000 + (beat === 5 ? 80 : 3);
  }, 7);
  const beats = [];
  new clock.ctx.SuperInterval(() => beats.push(Math.floor(clock.now() / 1000)), 1000);
  for (let i = 0; i < 8; i += 1) {
    clock.runNext();
  }
  assert.deepEqual(beats, [2, 3, 4, 5, 7, 8, 9, 10]);
});

test("on a busy page an interval keeps close to its rate, and ticks stay at least half a delay apart", () => {
  const random = seededRandom(4242);
  const clock = loadOnClock((dueMs) => {
    const time = dueMs + random() * 16;
    const block = Math.floor(time / 300) * 300; // the page is blocked for 120 ms in every 300 ms
    return time < block + 120 ? block + 120 + random() * 2 : time;
  }, 3);
  const tickTimes = [];
  new clock.ctx.SuperInterval(() => tickTimes.push(clock.now()), 100);
  for (let i = 0; i < 1000; i += 1) {
    clock.runNext();
  }
  const gaps = tickTimes.slice(1).map((time, i) => time - tickTimes[i]);
  assert.ok(Math.min(...gaps) >= 50, `shortest gap ${Math.min(...gaps)}`);
  const average = (tickTimes[999] - tickTimes[0]) / 999;
  assert.ok(average >= 99.9 && average < 102, `average gap ${average}`);
});

test("inside a very late interval tick, pause, resume, restart, and a throw keep one correct next tick", () => {
  const late = (callback) => {
    const clock = loadOnClock((dueMs) => dueMs + 300);
    const iv = new clock.ctx.SuperInterval(function () {
      callback(this, clock);
    }, 100);
    return { clock, iv };
  };

  const paused = late((iv) => iv.pause());
  paused.clock.runNext();
  assert.equal(paused.iv.remainingTime, 50);
  assert.deepEqual(paused.clock.waits(), []);
  paused.iv.resume();
  assert.deepEqual(paused.clock.waits(), [50]);

  const pausedTooLate = late((iv, clock) => {
    clock.advance(80); // the next tick is already due when pause() runs
    iv.pause();
  });
  pausedTooLate.clock.runNext();
  assert.equal(pausedTooLate.iv.remainingTime, 0);

  const pausedAndResumed = late((iv) => {
    iv.pause();
    iv.resume();
  });
  pausedAndResumed.clock.runNext();
  assert.deepEqual(pausedAndResumed.clock.waits(), [50]);

  const restarted = late((iv) => iv.restart());
  restarted.clock.runNext();
  assert.deepEqual(restarted.clock.waits(), [100]);

  const throwing = late(() => {
    throw new Error("from the callback");
  });
  for (let i = 0; i < 3; i += 1) {
    assert.throws(() => throwing.clock.runNext(), /from the callback/);
    assert.deepEqual(throwing.clock.waits(), [50]);
  }
});

test("the catch-up tick after resume() follows the same late-tick rule, and pause() inside it saves the real time left", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  let inside;
  const iv = new ctx.SuperInterval(function () {
    tickTimes.push(Date.now());
    if (tickTimes.length === 1) {
      inside = this.remainingTime;
      this.pause();
    }
  }, 100);

  t.mock.timers.tick(40);
  iv.pause();
  iv.resume(); // the catch-up tick is due at 100
  runLate(t, 60, 30); // and runs at 130
  assert.deepEqual(tickTimes, [130]);
  assert.equal(inside, 70);
  assert.equal(iv.status, "paused");
  assert.equal(iv.remainingTime, 70);

  t.mock.timers.tick(500); // resume at 630: the next tick is 70 ms later
  iv.resume();
  t.mock.timers.tick(69);
  assert.deepEqual(tickTimes, [130]);
  t.mock.timers.tick(1);
  assert.deepEqual(tickTimes, [130, 700]);
  iv.clear();
});

// --- Timer groups and pausables ---

// The names in getPausedBy().groups, as a plain array in this realm.
function groupNames(timer) {
  return [...timer.getPausedBy().groups];
}

// A pausable that records its calls in `log` as "<label>.pause" and "<label>.resume".
function makePausable(log, label, hooks = {}) {
  return {
    pause() {
      log.push(label + ".pause");
      if (hooks.pause) {
        hooks.pause();
      }
    },
    resume() {
      log.push(label + ".resume");
      if (hooks.resume) {
        hooks.resume();
      }
    },
  };
}

test("a group pauses and resumes only its own timers and keeps their remaining time", (t) => {
  const ctx = loadLibrary(t);
  const fired = [];
  const group = new ctx.SuperTimerGroup("lesson");
  const member = new ctx.SuperTimeout(() => fired.push("member"), 100);
  const other = new ctx.SuperTimeout(() => fired.push("other"), 100);
  assert.equal(group.add(member), true);
  assert.equal(group.has(member), true);
  assert.equal(group.has(other), false);
  assert.equal(group.size, 1);

  t.mock.timers.tick(30);
  assert.equal(group.pause(), true);
  assert.equal(group.pause(), false);
  assert.equal(group.isPaused, true);
  assert.equal(member.status, "paused");
  assert.equal(member.isPaused, true);
  assert.equal(member.remainingTime, 70);
  assert.deepEqual(groupNames(member), ["lesson"]);
  assert.equal(other.status, "running");

  t.mock.timers.tick(500);
  assert.deepEqual(fired, ["other"]);
  assert.equal(member.remainingTime, 70);
  assert.equal(group.resume(), true);
  assert.equal(group.resume(), false);
  t.mock.timers.tick(69);
  assert.deepEqual(fired, ["other"]);
  t.mock.timers.tick(1);
  assert.deepEqual(fired, ["other", "member"]);
});

test("a timer runs only when its own pause, the global pause, and every one of its groups let go", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const a = new ctx.SuperTimerGroup("a");
  const b = new ctx.SuperTimerGroup();
  const timer = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);
  a.add(timer);
  b.add(timer);
  t.mock.timers.tick(20);

  b.pause();
  timer.pause();
  ctx.pauseAllSuperTimers();
  a.pause();
  assert.deepEqual(holds(timer), [true, true, 2]);
  assert.deepEqual(groupNames(timer), ["a", null]);

  // ignoreGlobalPause escapes only the global pause; the groups still hold the timer.
  assert.equal(timer.resume({ ignoreGlobalPause: true }), true);
  assert.deepEqual(holds(timer), [false, false, 2]);
  assert.equal(timer.status, "paused");
  ctx.resumeAllSuperTimers();
  a.resume();
  assert.deepEqual(groupNames(timer), [null]);
  assert.equal(timer.status, "paused");
  t.mock.timers.tick(1000);
  assert.equal(calls, 0);
  assert.equal(timer.remainingTime, 80);

  b.resume();
  assert.equal(timer.status, "running");
  assert.deepEqual(holds(timer), [false, false, 0]);
  t.mock.timers.tick(80);
  assert.equal(calls, 1);
});

test("adding a running timer to a paused group pauses it at once, and removing it releases that hold", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  group.pause();
  const timer = new ctx.SuperInterval(() => {}, 100);
  t.mock.timers.tick(40);
  assert.equal(group.add(timer), true);
  assert.equal(group.add(timer), false);
  assert.equal(timer.status, "paused");
  assert.equal(timer.remainingTime, 60);
  t.mock.timers.tick(500);
  assert.equal(group.remove(timer), true);
  assert.equal(group.remove(timer), false);
  assert.equal(group.has(timer), false);
  assert.equal(group.size, 0);
  assert.equal(timer.status, "running");
  assert.equal(timer.remainingTime, 60);
  timer.clear();
});

test("an idle timer added to a paused group stays idle, and start() under the group's hold makes it paused with its full delay", (t) => {
  const ctx = loadLibrary(t);
  let calls = 0;
  const group = new ctx.SuperTimerGroup("g");
  group.pause();
  const timer = ctx.SuperTimeout.createStopped(() => {
    calls += 1;
  }, 100);
  assert.equal(group.add(timer), true);
  assert.equal(timer.status, "idle");
  assert.equal(group.has(timer), false);
  assert.equal(group.size, 0);
  assert.deepEqual(holds(timer), [false, false, 0]);

  t.mock.timers.tick(50);
  assert.equal(timer.start(), true);
  assert.equal(timer.status, "paused");
  assert.equal(timer.remainingTime, 100);
  assert.equal(group.has(timer), true);
  assert.equal(group.size, 1);
  assert.deepEqual(groupNames(timer), ["g"]);
  group.resume();
  t.mock.timers.tick(100);
  assert.equal(calls, 1);
});

test("a completed or cleared timer leaves the group's count but rejoins on restart(), unless remove() forgot the link", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  let calls = 0;
  const timeout = new ctx.SuperTimeout(() => {
    calls += 1;
  }, 100);
  const cleared = new ctx.SuperInterval(() => {}, 100);
  group.add(timeout);
  group.add(cleared);
  assert.equal(group.size, 2);

  t.mock.timers.tick(100);
  cleared.clear();
  assert.equal(calls, 1);
  assert.equal(group.has(timeout), false);
  assert.equal(group.has(cleared), false);
  assert.equal(group.size, 0);
  assert.equal(group.add(timeout), false, "the link is remembered");

  group.pause();
  timeout.restart();
  assert.equal(timeout.status, "paused");
  assert.equal(group.has(timeout), true);
  assert.equal(group.size, 1);

  // has() is false for the cleared timer, but remove() still forgets its link.
  assert.equal(group.remove(cleared), true);
  assert.equal(group.remove(cleared), false);
  cleared.restart();
  assert.equal(cleared.status, "running");
  assert.equal(group.has(cleared), false);
  cleared.clear();

  group.resume();
  t.mock.timers.tick(100);
  assert.equal(calls, 2);
});

test("a timeout restarted in its own callback while its group is paused starts paused", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  let calls = 0;
  const timer = new ctx.SuperTimeout(function () {
    calls += 1;
    if (calls === 1) {
      group.pause();
      this.restart();
    }
  }, 100);
  group.add(timer);
  t.mock.timers.tick(100);
  assert.equal(calls, 1);
  assert.equal(timer.status, "paused");
  assert.equal(timer.remainingTime, 100);
  assert.equal(group.has(timer), true);
  group.resume();
  t.mock.timers.tick(100);
  assert.equal(calls, 2);
});

test("an interval in a group keeps its remaining time across the group's pause", (t) => {
  const ctx = loadLibrary(t);
  const tickTimes = [];
  const group = new ctx.SuperTimerGroup("g");
  const iv = new ctx.SuperInterval(() => tickTimes.push(Date.now()), 100);
  group.add(iv);
  tickPeriods(t, 100, 1);
  t.mock.timers.tick(30);
  group.pause();
  t.mock.timers.tick(1000);
  group.resume();
  t.mock.timers.tick(70);
  assert.deepEqual(tickTimes, [100, 1200]);
  tickPeriods(t, 100, 1);
  assert.deepEqual(tickTimes, [100, 1200, 1300]);
  iv.clear();
});

test("start() on a timer that new already started names the groups that hold it", (t) => {
  const ctx = loadLibrary(t);
  const warnings = captureWarnings(ctx);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  const named = new ctx.SuperTimerGroup("lesson");
  const unnamed = new ctx.SuperTimerGroup();
  named.add(timer);
  unnamed.add(timer);
  named.pause();
  unnamed.pause();
  assert.equal(timer.start(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /paused by the group "lesson" and an unnamed group \(each group's resume\(\) releases its pause\)/);
});

test("SuperTimerGroup names are a string or null, and name is read-only", (t) => {
  const ctx = loadLibrary(t);
  assert.equal(new ctx.SuperTimerGroup().name, null);
  assert.equal(new ctx.SuperTimerGroup(null).name, null);
  assert.equal(new ctx.SuperTimerGroup("lesson").name, "lesson");
  assert.equal(new ctx.SuperTimerGroup("").name, "");
  for (const bad of [42, {}, ["a"], true, Symbol("s")]) {
    assert.throws(() => new ctx.SuperTimerGroup(bad), /name must be a string or null/);
  }
  const group = new ctx.SuperTimerGroup("lesson");
  assert.throws(() => {
    group.name = "other";
  }, TypeError);
  assert.equal(group.name, "lesson");
});

test("group.add() accepts timers and pausables, and rejects groups and other values", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  assert.throws(() => group.add(new ctx.SuperTimerGroup("inner")), /groups cannot be nested/);
  for (const bad of [undefined, null, 1, "x", {}, { pause() {} }, { pause() {}, resume: 1 }]) {
    assert.throws(() => group.add(bad), /needs a SuperTimeout, a SuperInterval, or an object with pause\(\) and resume\(\)/);
  }
  assert.equal(group.size, 0);
  const log = [];
  const item = makePausable(log, "p");
  assert.equal(group.add(item), true);
  assert.equal(group.add(item), false);
  assert.equal(group.has(item), true);
  assert.equal(group.size, 1);
  assert.equal(group.has({}), false);
  assert.equal(group.has(undefined), false);
  assert.equal(group.remove({}), false);
  assert.equal(group.remove(new ctx.SuperTimerGroup()), false);
  assert.equal(group.remove(item), true);
  assert.equal(group.remove(item), false);
  assert.deepEqual(log, []);
});

test("a pausable held by several sources gets pause() on the first hold and resume() on the last", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const item = makePausable(log, "p");
  const a = new ctx.SuperTimerGroup("a");
  const b = new ctx.SuperTimerGroup("b");
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(item), true);
  a.add(item);
  b.add(item);

  a.pause();
  ctx.pauseAllSuperTimers();
  b.pause();
  assert.deepEqual(log, ["p.pause"]);
  a.resume();
  ctx.resumeAllSuperTimers();
  assert.deepEqual(log, ["p.pause"]);
  b.resume();
  assert.deepEqual(log, ["p.pause", "p.resume"]);

  // Removing the item from its last holding source also releases it.
  b.pause();
  a.pause();
  assert.equal(a.remove(item), true);
  assert.deepEqual(log, ["p.pause", "p.resume", "p.pause"]);
  assert.equal(b.remove(item), true);
  assert.deepEqual(log, ["p.pause", "p.resume", "p.pause", "p.resume"]);

  ctx.pauseAllSuperTimers();
  assert.equal(ctx.unsubscribeFromSuperTimerGlobalPause(item), true);
  assert.equal(ctx.unsubscribeFromSuperTimerGlobalPause(item), false);
  assert.deepEqual(log, ["p.pause", "p.resume", "p.pause", "p.resume", "p.pause", "p.resume"]);
  ctx.resumeAllSuperTimers();
  assert.equal(log.length, 6);
});

test("pause-all holds only pausables added with subscribeToSuperTimerGlobalPause(), and one added during a global pause pauses at once", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const groupOnly = makePausable(log, "groupOnly");
  const lateGlobal = makePausable(log, "lateGlobal");
  const group = new ctx.SuperTimerGroup("g");
  group.add(groupOnly);

  ctx.pauseAllSuperTimers();
  assert.deepEqual(log, []);
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(lateGlobal), true);
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(lateGlobal), false);
  assert.deepEqual(log, ["lateGlobal.pause"]);
  ctx.resumeAllSuperTimers();
  assert.deepEqual(log, ["lateGlobal.pause", "lateGlobal.resume"]);

  // Pausables are not timers, so the active timer count ignores them.
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
});

test("subscribeToSuperTimerGlobalPause() and unsubscribeFromSuperTimerGlobalPause() reject timers and groups", (t) => {
  const ctx = loadLibrary(t);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  const group = new ctx.SuperTimerGroup("g");
  for (const fn of [ctx.subscribeToSuperTimerGlobalPause, ctx.unsubscribeFromSuperTimerGlobalPause]) {
    assert.throws(() => fn(timer), /does not accept a timer/);
    assert.throws(() => fn(group), /does not accept a SuperTimerGroup/);
  }
  for (const bad of [undefined, null, 1, {}, { pause() {} }]) {
    assert.throws(() => ctx.subscribeToSuperTimerGlobalPause(bad), /needs an object with pause\(\) and resume\(\)/);
    assert.equal(ctx.unsubscribeFromSuperTimerGlobalPause(bad), false);
  }
  assert.equal(ctx.unsubscribeFromSuperTimerGlobalPause({ pause() {}, resume() {} }), false);
  timer.clear();
});

test("addSuperPausable() and removeSuperPausable() are aliases that share the subscriptions and name themselves in errors", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const item = makePausable(log, "a");

  assert.equal(ctx.addSuperPausable(item), true);
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(item), false);
  ctx.pauseAllSuperTimers();
  ctx.resumeAllSuperTimers();
  assert.equal(ctx.unsubscribeFromSuperTimerGlobalPause(item), true);
  assert.equal(ctx.removeSuperPausable(item), false);
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(item), true);
  assert.equal(ctx.addSuperPausable(item), false);
  assert.equal(ctx.removeSuperPausable(item), true);
  assert.equal(log.length, 2); // one pause() and one resume()

  const group = new ctx.SuperTimerGroup();
  for (const name of ["subscribeToSuperTimerGlobalPause", "unsubscribeFromSuperTimerGlobalPause", "addSuperPausable", "removeSuperPausable"]) {
    assert.throws(() => ctx[name](group), (error) => error.message.startsWith(name + "() does not accept a SuperTimerGroup"));
  }
  for (const name of ["subscribeToSuperTimerGlobalPause", "addSuperPausable"]) {
    assert.throws(() => ctx[name](() => {}), (error) => error.message.startsWith(name + "() needs an object with pause()"));
  }
});

test("one throwing pausable rethrows its own error after the rest are handled", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const boom = new Error("boom");
  const group = new ctx.SuperTimerGroup("g");
  const timer = new ctx.SuperTimeout(() => {}, 100);
  group.add(timer);
  group.add(makePausable(log, "first", { pause: () => { throw boom; } }));
  group.add(makePausable(log, "second"));

  assert.throws(() => group.pause(), (error) => error === boom);
  assert.equal(group.isPaused, true);
  assert.equal(timer.status, "paused");
  assert.deepEqual(log, ["first.pause", "second.pause"]);
  assert.equal(group.resume(), true);
  assert.deepEqual(log, ["first.pause", "second.pause", "first.resume", "second.resume"]);
  assert.equal(timer.status, "running");
  timer.clear();
});

test("several throwing pausables are thrown together as one AggregateError", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const errors = [new Error("one"), new Error("two")];
  ctx.subscribeToSuperTimerGlobalPause(makePausable(log, "a", { resume: () => { throw errors[0]; } }));
  ctx.subscribeToSuperTimerGlobalPause(makePausable(log, "b"));
  ctx.subscribeToSuperTimerGlobalPause(makePausable(log, "c", { resume: () => { throw errors[1]; } }));
  ctx.pauseAllSuperTimers();
  assert.throws(() => ctx.resumeAllSuperTimers(), (error) => {
    assert.equal(error.name, "AggregateError");
    assert.deepEqual([...error.errors], errors);
    assert.match(error.message, /2 pausables threw during resumeAllSuperTimers\(\)/);
    return true;
  });
  assert.deepEqual(log, ["a.pause", "b.pause", "c.pause", "a.resume", "b.resume", "c.resume"]);
  // The global pause has ended, so a new global pause pauses all three again.
  ctx.pauseAllSuperTimers();
  assert.equal(log.length, 9);
});

test("a failed add() throws but leaves the pausable registered", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const boom = new Error("cannot pause");
  const item = makePausable(log, "p", { pause: () => { throw boom; } });
  const group = new ctx.SuperTimerGroup("g");
  group.pause();
  assert.throws(() => group.add(item), (error) => error === boom);
  assert.equal(group.has(item), true);
  assert.equal(group.size, 1);
  assert.equal(group.add(item), false);
  group.resume();
  assert.deepEqual(log, ["p.pause", "p.resume"]);

  ctx.pauseAllSuperTimers();
  const globalItem = makePausable(log, "q", { pause: () => { throw boom; } });
  assert.throws(() => ctx.subscribeToSuperTimerGlobalPause(globalItem), (error) => error === boom);
  assert.equal(ctx.subscribeToSuperTimerGlobalPause(globalItem), false);
  ctx.resumeAllSuperTimers();
  assert.deepEqual(log, ["p.pause", "p.resume", "q.pause", "q.resume"]);
});

test("pause-all and resume-all loop over a snapshot while pausables add, remove, and clear things", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  let lateTimer = null;
  const doomed = new ctx.SuperTimeout(() => {}, 100);
  const later = makePausable(log, "later");
  const extra = makePausable(log, "extra");
  const removed = makePausable(log, "removed");
  const first = makePausable(log, "first", {
    pause: () => {
      ctx.subscribeToSuperTimerGlobalPause(later);
      ctx.unsubscribeFromSuperTimerGlobalPause(removed);
      doomed.clear();
      lateTimer = new ctx.SuperTimeout(() => {}, 100);
    },
    resume: () => {
      ctx.unsubscribeFromSuperTimerGlobalPause(later);
      ctx.subscribeToSuperTimerGlobalPause(extra);
    },
  });
  ctx.subscribeToSuperTimerGlobalPause(first);
  ctx.subscribeToSuperTimerGlobalPause(removed);

  ctx.pauseAllSuperTimers();
  assert.deepEqual(log, ["first.pause", "later.pause"]);
  assert.equal(doomed.status, "cleared");
  assert.equal(lateTimer.status, "paused");

  ctx.resumeAllSuperTimers();
  // later is released once, by unsubscribeFromSuperTimerGlobalPause(), and extra joins with nothing to pause it.
  assert.deepEqual(log, ["first.pause", "later.pause", "first.resume", "later.resume"]);
  assert.equal(lateTimer.status, "running");
  // first.pause() adds later again, which pauses it at once, before the loop reaches extra.
  ctx.pauseAllSuperTimers();
  assert.deepEqual(log.slice(4), ["first.pause", "later.pause", "extra.pause"]);
  lateTimer.clear();
});

test("group.pause() and group.resume() loop over a snapshot while pausables change the group", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const group = new ctx.SuperTimerGroup("g");
  const timer = new ctx.SuperTimeout(() => {}, 100);
  const removed = makePausable(log, "removed");
  const joined = makePausable(log, "joined");
  const first = makePausable(log, "first", {
    pause: () => {
      group.remove(removed);
      group.add(joined);
      group.remove(timer);
    },
    resume: () => {
      group.remove(joined);
    },
  });
  group.add(first);
  group.add(removed);
  group.add(timer);

  group.pause();
  assert.deepEqual(log, ["first.pause", "joined.pause"]);
  assert.equal(timer.status, "running");
  assert.equal(group.size, 2);

  group.resume();
  assert.deepEqual(log, ["first.pause", "joined.pause", "first.resume", "joined.resume"]);
  assert.equal(group.size, 1);
  timer.clear();
});

test("group.clearTimers() clears the group's running, paused, and idle timers, which keep their link for restart()", (t) => {
  const ctx = loadLibrary(t);
  const log = [];
  const group = new ctx.SuperTimerGroup("g");
  const running = new ctx.SuperTimeout(() => log.push("running fired"), 100);
  const paused = new ctx.SuperInterval(() => log.push("paused ticked"), 100);
  const idle = ctx.SuperTimeout.createStopped(() => log.push("idle fired"), 100);
  const outsider = new ctx.SuperTimeout(() => log.push("outsider fired"), 100);
  group.add(running);
  group.add(paused);
  group.add(idle);
  group.add(makePausable(log, "p"));
  paused.pause();

  assert.equal(group.clearTimers(), 3);
  assert.equal(running.status, "cleared");
  assert.equal(paused.status, "cleared");
  assert.equal(idle.status, "cleared");
  assert.equal(outsider.status, "running");
  assert.equal(group.size, 1, "only the pausable is left");
  assert.equal(group.isPaused, false);
  assert.equal(group.clearTimers(), 0);

  group.pause();
  assert.deepEqual(log, ["p.pause"]);
  running.restart();
  idle.restart();
  assert.equal(running.status, "paused");
  assert.equal(idle.status, "paused");
  assert.equal(group.has(running), true);
  assert.equal(group.clearTimers(), 2);
  assert.equal(group.isPaused, true);
  assert.equal(group.add(running), false, "the link is still remembered");

  t.mock.timers.tick(100);
  assert.deepEqual(log, ["p.pause", "outsider fired"]);
});

test("group.clearTimers() skips idle timers that were removed, cleared, or started meanwhile", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  const removed = ctx.SuperTimeout.createStopped(() => {}, 100);
  const cleared = ctx.SuperTimeout.createStopped(() => {}, 100);
  const started = ctx.SuperTimeout.createStopped(() => {}, 100);
  const finished = ctx.SuperTimeout.createStopped(() => {}, 50);
  for (const timer of [removed, cleared, started, finished]) {
    group.add(timer);
  }
  assert.equal(group.size, 0, "idle timers are not counted");
  assert.equal(group.remove(removed), true);
  cleared.clear();
  started.start();
  finished.start();
  t.mock.timers.tick(50);
  assert.equal(finished.status, "completed");

  assert.equal(group.clearTimers(), 1, "only the started timer is left to clear");
  assert.equal(removed.status, "idle");
  assert.equal(started.status, "cleared");
  assert.equal(finished.status, "completed");
});

test("group.clearTimers({ unlink: true }) also drops the links of the timers it clears, including idle ones", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  const running = new ctx.SuperTimeout(() => {}, 100);
  const idle = ctx.SuperTimeout.createStopped(() => {}, 100);
  const completed = new ctx.SuperTimeout(() => {}, 50);
  group.add(running);
  group.add(idle);
  group.add(completed);
  t.mock.timers.tick(50);

  assert.equal(group.clearTimers({ unlink: true }), 2);
  assert.equal(running.status, "cleared");
  assert.equal(idle.status, "cleared");
  group.pause();
  running.restart();
  idle.restart();
  assert.equal(running.status, "running", "no longer in the paused group");
  assert.equal(idle.status, "running");
  assert.equal(group.has(running), false);
  assert.equal(group.remove(running), false);

  // A completed timer is not held by the group, so its link stays.
  completed.restart();
  assert.equal(completed.status, "paused");
  assert.equal(group.has(completed), true);
  running.clear();
  idle.clear();
  completed.clear();
});

test("group.clearTimers() options must be an object with a boolean unlink", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  const timer = new ctx.SuperTimeout(() => {}, 100);
  group.add(timer);
  assert.throws(() => group.clearTimers(null), /clearTimers\(\) options must be an object such as \{ unlink: true \}/);
  assert.throws(() => group.clearTimers("unlink"), /options must be an object/);
  assert.throws(() => group.clearTimers([]), /options must be an object/);
  assert.throws(() => group.clearTimers({ unlinked: true }), /clearTimers\(\) got an unknown option: unlinked \(did you mean unlink\?\)/);
  assert.throws(() => group.clearTimers({ unLink: true }), /unknown option: unLink \(did you mean unlink\?\)/);
  assert.throws(() => group.clearTimers({ unlnk: true }), /unknown option: unlnk \(did you mean unlink\?\)/);
  assert.throws(() => group.clearTimers({ force: true }), (error) => /unknown option: force$/.test(error.message));
  assert.throws(() => group.clearTimers(true), /clearTimers\(\) takes an options object: pass \{ unlink: true \}, not true/);
  assert.throws(() => group.clearTimers(false), /pass \{ unlink: false \}, not false/);
  assert.throws(() => group.clearTimers({ unlink: 1 }), /clearTimers\(\) option unlink must be true or false/);
  assert.equal(timer.status, "running", "a rejected call clears nothing");

  assert.equal(group.clearTimers({}), 1);
  timer.restart();
  assert.equal(group.clearTimers({ unlink: false }), 1);
  timer.restart();
  assert.equal(group.has(timer), true);
  timer.clear();
});

test("an interval can clear its own group's timers from inside its tick", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  let ticks = 0;
  let cleared = null;
  const other = new ctx.SuperTimeout(() => {}, 500);
  const iv = new ctx.SuperInterval(() => {
    ticks += 1;
    cleared = group.clearTimers();
  }, 100);
  group.add(other);
  group.add(iv);
  tickPeriods(t, 100, 3);
  assert.equal(ticks, 1);
  assert.equal(cleared, 2);
  assert.equal(iv.status, "cleared");
  assert.equal(other.status, "cleared");
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
});

test("resume() points out a likely typo or a bare boolean in its options", (t) => {
  const ctx = loadLibrary(t);
  const timer = new ctx.SuperTimeout(() => {}, 100);
  assert.throws(() => timer.resume(true), /resume\(\) takes an options object: pass \{ ignoreGlobalPause: true \}, not true/);
  assert.throws(() => timer.resume({ ignoreGlobalPaused: true }), /unknown option: ignoreGlobalPaused \(did you mean ignoreGlobalPause\?\)/);
  assert.throws(() => timer.resume({ ignoreglobalpause: true }), /did you mean ignoreGlobalPause\?/);
  assert.throws(() => timer.resume({ extra: 1 }), (error) => /unknown option: extra$/.test(error.message));
  timer.clear();
});

test("an option is read once, so a getter cannot pass the check with one value and act with another", (t) => {
  const ctx = loadLibrary(t);
  const group = new ctx.SuperTimerGroup("g");
  const timer = new ctx.SuperTimeout(() => {}, 100);
  group.add(timer);
  let reads = 0;
  const options = {
    get unlink() {
      reads += 1;
      return reads === 1 ? true : "surprise";
    },
  };
  assert.equal(group.clearTimers(options), 1);
  assert.equal(reads, 1);
  group.pause();
  timer.restart();
  assert.equal(timer.status, "running", "unlink: true was used");
  timer.clear();
});

// A stand-in for the add-on's FrameLoop, built on the core's internal hook. frame(ms) moves the
// clock and then runs the requested ticks as a browser runs one animation frame.
function loadWithLoop(t) {
  class Loop {
    constructor(callback, stopped = false) {
      if (!(Loop.prototype instanceof Object.getPrototypeOf(ctx.SuperTimeout))) {
        internals.adopt(Loop); // on first use, as the add-on does
      }
      const driver = {
        name: "Loop",
        request(tick) {
          lastId += 1;
          requests.set(lastId, tick);
          return lastId;
        },
        cancel: (id) => assert.ok(requests.delete(id), "cancelled a request that was not pending"),
        argument: (runningMs) => ({ runningMs }),
      };
      return internals.createTimer(new.target, callback, driver, stopped);
    }
  }
  const ctx = loadLibrary(t); // after the class, which must not need the core yet
  const { internals } = ctx[Symbol.for("SuperTimeout-JS")];
  const requests = new Map();
  let lastId = 0;
  return {
    ctx,
    Loop,
    requests,
    frame(ms = 16, timeOffset = 0) {
      t.mock.timers.tick(ms);
      for (const id of [...requests.keys()]) {
        const tick = requests.get(id);
        if (tick) {
          requests.delete(id);
          tick(Date.now() + timeOffset);
        }
      }
    },
  };
}

test("the load marker carries a frozen, versioned hook for the add-on, and adds no global", (t) => {
  const ctx = loadLibrary(t);
  const marker = ctx[Symbol.for("SuperTimeout-JS")];

  assert.equal(marker.internals.revision, 1);
  assert.ok(Object.isFrozen(marker));
  assert.ok(Object.isFrozen(marker.internals));
  assert.equal(ctx.DrivenTimer, undefined);
  assert.equal(ctx.internals, undefined);
});

test("a timer still needs a real delay: the delay-free mode cannot be reached from outside", (t) => {
  const { SuperTimeout, SuperInterval } = loadLibrary(t);
  for (const delay of [undefined, null, "100", Symbol("noDelay")]) {
    assert.throws(() => new SuperTimeout(() => {}, delay), /delay must be a finite number/);
    assert.throws(() => SuperInterval.createStopped(() => {}, delay), /delay must be a finite number/);
  }
});

test("a driven timer ticks on each frame, with this as the timer and the running time since the last tick", (t) => {
  const { ctx, Loop, requests, frame } = loadWithLoop(t);
  const calls = [];
  const loop = new Loop(function (argument, ...rest) {
    calls.push([this, argument.runningMs, rest.length]);
  });

  assert.equal(calls.length, 0); // never during new
  assert.equal(requests.size, 1);
  frame(5);
  frame(16);
  frame(40);
  assert.deepEqual(calls.map(([, runningMs]) => runningMs), [null, 16, 40]);
  assert.ok(calls.every(([self, , extra]) => self === loop && extra === 0));
  assert.equal(requests.size, 1);

  assert.ok(loop instanceof Loop);
  assert.equal(loop.status, "running");
  assert.equal(ctx.getActiveSuperTimerCount(), 1);
  loop.clear();
  assert.equal(loop.status, "cleared");
  assert.equal(requests.size, 0);
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
});

test("a subclass of the adopted class works, and keeps its own fields", (t) => {
  const { Loop, frame } = loadWithLoop(t);
  class CountingLoop extends Loop {
    #count = 0;
    constructor() {
      super(() => (this.#count += 1));
    }
    get count() {
      return this.#count;
    }
  }
  const loop = new CountingLoop();
  frame();
  frame();
  assert.equal(loop.count, 2);
  assert.ok(loop instanceof CountingLoop && loop instanceof Loop);
  loop.clear();
});

test("a driven timer has no delay and no remainingTime in any state", (t) => {
  const { Loop } = loadWithLoop(t);
  const loop = new Loop(() => {}, true);
  const states = [];
  const check = () => {
    states.push(loop.status);
    assert.equal(loop.delay, undefined);
    assert.equal(loop.remainingTime, undefined);
  };
  check();
  loop.start();
  check();
  loop.pause();
  check();
  loop.clear();
  check();
  assert.deepEqual(states, ["idle", "running", "paused", "cleared"]);
});

test("the running time of a driven timer leaves out every pause, inside and between frames", (t) => {
  const { ctx, Loop, requests, frame } = loadWithLoop(t);
  const group = new ctx.SuperTimerGroup("enemies");
  const seen = [];
  const loop = new Loop(({ runningMs }) => seen.push(runningMs));
  assert.equal(group.add(loop), true);
  frame();
  frame(16);

  for (const [hold, release] of [
    [() => loop.pause(), () => loop.resume()],
    [() => ctx.pauseAllSuperTimers(), () => ctx.resumeAllSuperTimers()],
    [() => group.pause(), () => group.resume()],
  ]) {
    t.mock.timers.tick(6); // running
    hold();
    assert.equal(loop.status, "paused");
    assert.equal(requests.size, 0);
    frame(5000); // held: no frame
    release();
    assert.equal(requests.size, 1);
    frame(4); // running again
  }
  assert.deepEqual(seen, [null, 16, 10, 10, 10]);

  // Two holds in one frame, the second while the first still holds: only the time outside both counts.
  t.mock.timers.tick(3);
  loop.pause();
  t.mock.timers.tick(100);
  ctx.pauseAllSuperTimers();
  loop.resume();
  t.mock.timers.tick(100);
  ctx.resumeAllSuperTimers();
  t.mock.timers.tick(2);
  loop.pause();
  t.mock.timers.tick(100);
  loop.resume();
  frame(4);
  assert.equal(seen.at(-1), 9);
  loop.clear();
});

test("a frame time from before the timer resumed counts as no running time, and is not counted later", (t) => {
  const { Loop, frame } = loadWithLoop(t);
  const seen = [];
  const loop = new Loop(({ runningMs }) => seen.push(runningMs));
  frame();
  loop.pause();
  t.mock.timers.tick(50);
  loop.resume();
  frame(0, -5); // the browser's frame began 5 ms before resume()
  frame(16);
  assert.deepEqual(seen, [null, 0, 16]);
  loop.clear();
});

test("start() and restart() begin a new run of a driven timer, and resume() does not", (t) => {
  const { ctx, Loop, requests, frame } = loadWithLoop(t);
  const seen = [];
  const loop = new Loop(({ runningMs }) => seen.push(runningMs), true);
  assert.equal(requests.size, 0);
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
  frame();
  assert.equal(loop.start(), true);
  frame();
  frame(16);
  assert.deepEqual(seen, [null, 16]);

  loop.restart();
  assert.equal(requests.size, 1);
  frame(16);
  assert.deepEqual(seen, [null, 16, null]);

  // Also when it restarts under a pause.
  ctx.pauseAllSuperTimers();
  loop.restart();
  assert.equal(loop.status, "paused");
  assert.equal(requests.size, 0);
  ctx.resumeAllSuperTimers();
  loop.pause();
  loop.resume();
  frame(16);
  frame(16);
  assert.deepEqual(seen, [null, 16, null, null, 16]);

  loop.clear();
  loop.restart();
  frame(16);
  assert.equal(seen.at(-1), null);
  loop.clear();
});

test("a driven timer created under the global pause waits for it, or runs through it when told to", (t) => {
  const { ctx, Loop, requests, frame } = loadWithLoop(t);
  let ticks = 0;
  ctx.pauseAllSuperTimers();
  const waiting = new Loop(() => (ticks += 1));
  assert.equal(waiting.status, "paused");
  assert.equal(requests.size, 0);
  assert.equal(waiting.getPausedBy().global, true);
  frame();
  assert.equal(ticks, 0);

  assert.equal(waiting.resume({ ignoreGlobalPause: true }), true);
  frame();
  assert.equal(ticks, 1);
  ctx.resumeAllSuperTimers();
  assert.equal(requests.size, 1);
  ctx.pauseAllSuperTimers();
  assert.equal(requests.size, 0);
  waiting.clear();
});

test("inside a driven timer's callback, control calls leave the right number of requests", (t) => {
  const { ctx, Loop, requests, frame } = loadWithLoop(t);
  let action = null;
  const seen = [];
  const loop = new Loop(function ({ runningMs }) {
    seen.push(runningMs);
    const run = action;
    action = null;
    if (run) {
      run(this);
    }
  });
  frame();

  action = (self) => {
    t.mock.timers.tick(3); // the callback works for 3 ms, then pauses
    self.pause();
  };
  frame(16);
  assert.equal(requests.size, 0);
  t.mock.timers.tick(1000);
  loop.resume();
  frame(4);
  assert.deepEqual(seen, [null, 16, 7]);

  action = (self) => {
    self.pause();
    self.resume();
  };
  frame(16);
  assert.equal(requests.size, 1);

  action = (self) => self.restart();
  frame(16);
  assert.equal(requests.size, 1);
  frame(16);
  assert.deepEqual(seen, [null, 16, 7, 16, 16, null]);

  action = () => ctx.pauseAllSuperTimers();
  frame(16);
  assert.equal(requests.size, 0);
  ctx.resumeAllSuperTimers();
  assert.equal(requests.size, 1);

  action = () => {
    throw new Error("from the callback");
  };
  assert.throws(() => frame(16), /from the callback/);
  assert.equal(loop.status, "running");
  assert.equal(requests.size, 1);
  frame(16);
  assert.equal(seen.at(-1), 16);

  action = (self) => self.clear();
  frame(16);
  assert.equal(requests.size, 0);
  assert.equal(loop.status, "cleared");
});

test("a driven timer ignores a tick it has cancelled or already used", (t) => {
  const { Loop, requests, frame } = loadWithLoop(t);
  let ticks = 0;
  const loop = new Loop(() => (ticks += 1));
  const [beforePause] = requests.values();
  loop.pause();
  beforePause(Date.now());
  loop.resume();
  beforePause(Date.now());
  assert.equal(ticks, 0);
  const [current] = requests.values();
  frame();
  current(Date.now()); // run twice by mistake
  assert.equal(ticks, 1);
  assert.equal(requests.size, 1);
  loop.clear();
});

test("groups and pause-all treat a driven timer as a timer, not as a pausable", (t) => {
  const { ctx, Loop, requests } = loadWithLoop(t);
  const group = new ctx.SuperTimerGroup();
  group.pause();
  const loop = new Loop(() => {});
  group.add(loop);
  assert.equal(loop.status, "paused");
  assert.equal(requests.size, 0);
  assert.equal(group.has(loop), true);
  assert.equal(group.size, 1);
  assert.throws(() => ctx.subscribeToSuperTimerGlobalPause(loop), /does not accept a timer/);
  assert.equal(group.remove(loop), true);
  assert.equal(loop.status, "running");

  const idle = new Loop(() => {}, true);
  group.add(loop);
  group.add(idle);
  assert.equal(group.clearTimers(), 2);
  assert.equal(idle.status, "cleared");
  assert.equal(ctx.getActiveSuperTimerCount(), 0);
});

test("start() warnings name the driven timer's own class, and a stopped one does not affect the next timer", (t) => {
  const { ctx, Loop } = loadWithLoop(t);
  const warnings = captureWarnings(ctx);
  const loop = new Loop(() => {});
  assert.equal(loop.start(), false);
  assert.equal(loop.start(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^Loop\.start\(\) was ignored: new already started this timer.*Use Loop\.createStopped\(\)/);

  assert.throws(() => new Loop("not a function", true), /valid callback function/);
  const timeout = new ctx.SuperTimeout(() => {}, 100);
  assert.equal(timeout.status, "running");
  timeout.clear();
  loop.clear();
});
