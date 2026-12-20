"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "supertimeout.js");
const sourceCode = fs.readFileSync(sourcePath, "utf8");

function loadLibrary(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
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
  };
  vm.runInNewContext(sourceCode, ctx);
  return ctx;
}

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
  const { SuperTimeout, Date: MockDate } = loadLibrary(t);
  let calls = 0;

  const timer = new SuperTimeout(() => {
    calls += 1;
  }, 50);

  // Simulate heavy throttling / GC pause before pause() runs
  const baseNow = MockDate.now;
  MockDate.now = () => baseNow() + 500;
  try {
    timer.pause();
  } finally {
    MockDate.now = baseNow;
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

test("SuperTimeout throwing callback does not leak in global list", (t) => {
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

test("pauseAllSuperTimers, resumeAllSuperTimers, and unpauseAllSuperTimers alias only affect live instances and snapshot safely", (t) => {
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

  // Snapshot safety: a timer that clears itself during unpauseAllSuperTimers (alias)
  const selfClearing = new SuperTimeout(() => {}, 200);
  pauseAllSuperTimers();
  selfClearing.resume = function () {
    this.clear();
  };
  unpauseAllSuperTimers();

  assert.equal(selfClearing.status, "cleared");
  assert.equal(live.status, "running");
  assert.equal(getActiveSuperTimerCount(), 1);

  pauseAllSuperTimers();
  assert.equal(live.status, "paused");
  resumeAllSuperTimers();
  assert.equal(live.status, "running");

  t.mock.timers.tick(50);
  assert.equal(liveFired, 1);
  assert.equal(clearedFired, 0);
});

test("pausing an already-paused timer is harmless for timeouts and intervals", (t) => {
  const { SuperTimeout, SuperInterval, pauseAllSuperTimers, getActiveSuperTimerCount } =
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

  // Repeated resume must not schedule a second native timer.
  timeout.resume();
  timeout.resume();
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
