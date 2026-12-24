/*!
 * SuperTimeout-JS 2.1.0-dev
 * Copyright © 2024–2027 Manheart Earthman.
 * Community Source-Available License: https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/main/LICENSE
 */
// SuperTimeout and SuperInterval
// Author  : Manheart G. W. Earthman = B. A. Bilgekılınç Topraksoy = 土本 智一勇夫剛志 = محمد سهيل البر الترابي
// supertimeout.js was created during the development of https://speakworldlanguages.app

(function (global) {
  "use strict";

  const VERSION = "2.1.0-dev";

  function warn(message) {
    if (typeof console !== "undefined" && console && typeof console.warn === "function") {
      console.warn(message);
    }
  }

  // build-esm: start load guard
  // If another copy already loaded, keep it so every timer stays in one registry.
  const kLoaded = Symbol.for("SuperTimeout-JS");
  const loaded = global[kLoaded];
  if (loaded) {
    if (loaded.version !== VERSION) {
      warn("SuperTimeout-JS " + VERSION + " was loaded after " + loaded.version + "; keeping " + loaded.version + ".");
    }
    return;
  }
  // build-esm: end load guard

  const MAX_DELAY_MS = 2147483647; // 32-bit signed int limit used by native setTimeout/setInterval
  // The most lateness an interval tick makes up for; capped at delay / 2 per timer.
  const LATE_TICK_TOLERANCE_MS = 50;
  const NO_DELAY = Symbol("noDelay"); // passed as the delay by DrivenTimer only
  const activeTimers = new Set();

  // The global pause lasts from pauseAllSuperTimers() until resumeAllSuperTimers().
  // Each global pause gets a new id, so a timer's ignoreGlobalPause exception ends with it.
  // Separate copies with the same major version share it. Later 2.x versions must keep this shape.
  const globalPause = connectToOtherCopies() || { protocol: 1, paused: false, pauseId: 0, copies: new Set() };

  function connectToOtherCopies() {
    const kShared = Symbol.for("SuperTimeout-JS shared pause");
    if (!global[kShared]) {
      Object.defineProperty(global, kShared, { value: {} }); // major version -> shared global pause
    }
    const majors = global[kShared];
    const major = VERSION.split(".")[0];
    const separate = Object.keys(majors).filter((key) => key !== major || majors[key].protocol !== 1);
    if (separate.length > 0) {
      warn("SuperTimeout-JS " + VERSION + " cannot share pauseAllSuperTimers() with the copy of version " +
        separate.join(".x and ") + ".x that is also loaded; each pauses only its own timers.");
    }
    if (!majors[major]) {
      majors[major] = { protocol: 1, paused: false, pauseId: 0, copies: new Set() };
    }
    return majors[major].protocol === 1 ? majors[major] : null;
  }

  // Pausables are objects with pause() and resume(). Each record says which sources may hold it.
  // Records are weak, so a dropped group and its pausables can be garbage-collected together.
  const pausableRecords = new WeakMap(); // item -> { global, groups, paused }
  const globalPausables = new Set(); // items added with subscribeToSuperTimerGlobalPause()

  // True when key is within two edits of name, ignoring case, for "did you mean" hints.
  function isNearMiss(key, name) {
    const a = key.toLowerCase();
    const b = name.toLowerCase();
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i += 1) {
      const next = [i];
      for (let j = 1; j <= b.length; j += 1) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      row = next;
    }
    return row[b.length] <= 2;
  }

  // Strict, so a mistyped option throws instead of quietly doing the default.
  function readBooleanOption(options, caller, name) {
    if (options === undefined) {
      return false;
    }
    if (typeof options === "boolean") {
      throw new Error(caller + " takes an options object: pass { " + name + ": " + options + " }, not " + options);
    }
    if (typeof options !== "object" || options === null || Array.isArray(options)) {
      throw new Error(caller + " options must be an object such as { " + name + ": true }");
    }
    for (const key of Object.keys(options)) {
      if (key !== name) {
        const hint = isNearMiss(key, name) ? " (did you mean " + name + "?)" : "";
        throw new Error(caller + " got an unknown option: " + key + hint);
      }
    }
    if (!(name in options)) {
      return false;
    }
    const value = options[name]; // read once, so a getter cannot change it between check and use
    if (typeof value !== "boolean") {
      throw new Error(caller + " option " + name + " must be true or false");
    }
    return value;
  }

  // Monotonic clock, so changing the system clock does not move remaining times.
  const perf = global.performance;
  const now = perf && typeof perf.now === "function" ? () => perf.now() : () => Date.now();

  // Module-private symbols so SuperTimer and its subclasses share hooks without exposing public methods.
  const kStart = Symbol("start");
  const kSchedule = Symbol("schedule");
  const kClearNative = Symbol("clearNative");
  const kComplete = Symbol("complete");
  const kInvokeCallback = Symbol("invokeCallback");
  const kIsActiveToken = Symbol("isActiveToken");
  const kBeginTick = Symbol("beginTick");
  const kAutoStart = Symbol("autoStart");
  const kSync = Symbol("sync");
  const kHeldByGlobal = Symbol("heldByGlobal");
  const kIsHeld = Symbol("isHeld");
  const kSetActive = Symbol("setActive");
  const kLink = Symbol("link");
  const kUnlink = Symbol("unlink");
  const kTrack = Symbol("track");
  const kSyncMembers = Symbol("syncMembers");
  const kClear = Symbol("clear");
  const kName = Symbol("name");
  const kRequest = Symbol("request");

  function isPausable(item) {
    return (typeof item === "object" || typeof item === "function") && item !== null &&
      typeof item.pause === "function" && typeof item.resume === "function";
  }

  function pausableRecord(item) {
    let record = pausableRecords.get(item);
    if (!record) {
      record = { global: false, groups: new Set(), paused: false };
      pausableRecords.set(item, record);
    }
    return record;
  }

  // Calls pause() when the first hold appears and resume() when the last one goes.
  // The records change before user code runs; its errors are collected for throwCollected().
  function syncPausable(item, errors) {
    const record = pausableRecords.get(item);
    if (!record) {
      return;
    }
    let held = record.global && globalPause.paused;
    for (const group of record.groups) {
      held = held || group.isPaused;
    }
    if (!record.global && record.groups.size === 0) {
      pausableRecords.delete(item);
    }
    if (held === record.paused) {
      return;
    }
    record.paused = held;
    try {
      if (held) {
        item.pause();
      } else {
        item.resume();
      }
    } catch (error) {
      errors.push(error);
    }
  }

  // One error is rethrown as it is; several become one AggregateError.
  function throwCollected(errors, caller) {
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, errors.length + " pausables threw during " + caller);
    }
  }

  // Set only while createStopped() runs the constructor; the constructor consumes it first.
  let nextStartsStopped = false;

  function createStopped(Timer, callback, delay, args) {
    nextStartsStopped = true;
    try {
      return new Timer(callback, delay, ...args);
    } finally {
      nextStartsStopped = false;
    }
  }

  class SuperTimer {
    #callback;
    #args;
    #delay;
    #startTime = null;
    #remainingTime;
    #status = "idle"; // "idle" | "running" | "paused" | "cleared" | "completed"
    #token = 0;
    #createdStopped;
    #autoStarted = false; // running or paused only because the constructor started it
    #warnedStart = false;
    #selfHold = false; // set by pause(), released by resume()
    #exemptPauseId = 0; // id of the global pause this timer may run through
    #groups = new Set(); // groups this timer belongs to, remembered while it is not active

    constructor(callback, delay, args) {
      this.#createdStopped = nextStartsStopped;
      nextStartsStopped = false;
      if (typeof callback !== "function") {
        throw new Error("SuperTimer needs a valid callback function");
      }
      this.#callback = callback;
      this.#args = args;
      if (delay === NO_DELAY) {
        return; // delay and remainingTime stay undefined
      }
      if (typeof delay !== "number" || !Number.isFinite(delay)) {
        throw new Error("SuperTimer delay must be a finite number");
      }
      if (delay <= 0) {
        throw new Error("SuperTimer delay time must be greater than 0");
      }
      if (delay > MAX_DELAY_MS) {
        throw new Error("SuperTimer delay must not exceed " + MAX_DELAY_MS + " ms");
      }

      this.#delay = Math.ceil(delay);
      this.#remainingTime = this.#delay;
    }

    get delay() {
      return this.#delay;
    }

    get status() {
      return this.#status;
    }

    get isPaused() {
      return this.#status === "paused";
    }

    get remainingTime() {
      if (this.#delay === undefined) {
        return undefined;
      }
      if (this.#status === "completed" || this.#status === "cleared") {
        return 0;
      }
      if (this.#status === "running") {
        const elapsedTime = now() - this.#startTime;
        return Math.ceil(Math.max(0, Math.min(this.#delay, this.#remainingTime - elapsedTime)));
      }
      return this.#remainingTime;
    }

    [kStart]() {
      if (this.#status !== "idle") {
        throw new Error("SuperTimer is already ticking, paused, cleared, or completed");
      }
      this.#token += 1;
      this.#status = "running";
      this.#startTime = now();
      this[kSetActive](true);
      if (this[kIsHeld]()) {
        this.#status = "paused";
        return;
      }
      this[kSchedule](this.#token, this.#remainingTime);
    }

    [kHeldByGlobal]() {
      return globalPause.paused && this.#exemptPauseId !== globalPause.pauseId;
    }

    [kIsHeld]() {
      if (this.#selfHold || this[kHeldByGlobal]()) {
        return true;
      }
      for (const group of this.#groups) {
        if (group.isPaused) {
          return true;
        }
      }
      return false;
    }

    // Active timers are counted by getActiveSuperTimerCount() and by their groups' has() and size.
    [kSetActive](active) {
      if (active) {
        activeTimers.add(this);
      } else {
        activeTimers.delete(this);
      }
      for (const group of this.#groups) {
        group[kTrack](this, active ? "active" : null);
      }
    }

    [kLink](group) {
      if (this.#groups.has(group)) {
        return false;
      }
      this.#groups.add(group);
      if (this.#status === "running" || this.#status === "paused") {
        group[kTrack](this, "active");
      } else if (this.#status === "idle") {
        group[kTrack](this, "idle");
      }
      this[kSync]();
      return true;
    }

    [kUnlink](group) {
      if (!this.#groups.delete(group)) {
        return false;
      }
      group[kTrack](this, null);
      this[kSync]();
      return true;
    }

    // Brings the native timer in line with the holds: paused while any source holds it, running otherwise.
    [kSync]() {
      const held = this[kIsHeld]();
      if (this.#status === "running" && held) {
        this[kClearNative]();
        // Clamp to [0, delay]; 0 means due immediately (fires on next macrotask when resumed).
        this.#remainingTime = this.remainingTime;
        this.#status = "paused";
      } else if (this.#status === "paused" && !held) {
        this.#token += 1;
        this.#status = "running";
        this.#startTime = now();
        this[kSchedule](this.#token, this.#remainingTime);
      }
    }

    [kAutoStart]() {
      if (!this.#createdStopped) {
        this[kStart]();
        this.#autoStarted = true;
      }
    }

    [kIsActiveToken](token) {
      return this.#status === "running" && this.#token === token;
    }

    [kInvokeCallback](args = this.#args) {
      this.#callback.apply(this, args);
    }

    [kComplete]() {
      this.#remainingTime = 0;
      this.#status = "completed";
      // Delist before invoking callback so a callback calling restart() re-enlists cleanly.
      this[kSetActive](false);
      this.#callback.apply(this, this.#args);
    }

    // Starts the next interval period before the callback runs and returns the wait until its tick.
    // The next tick is due one delay after this one was due; lateness beyond the tolerance pushes
    // it back. A full restart after a late tick would skip every other wake-up in a hidden tab.
    [kBeginTick](tickTime) {
      const lateness = tickTime - (this.#startTime + this.#remainingTime);
      const tolerance = Math.min(LATE_TICK_TOLERANCE_MS, this.#delay / 2);
      this.#startTime = tickTime;
      this.#remainingTime = Math.min(MAX_DELAY_MS, this.#delay - Math.min(lateness, tolerance));
      return this.#remainingTime;
    }

    start() {
      if (this.#status === "idle") {
        this.#autoStarted = false;
        this[kStart]();
        return true;
      }

      // Warn only where the call is probably a mistake, at most once per timer.
      const name = this[kName];
      let reason = null;
      if (this.#status === "completed" || this.#status === "cleared") {
        reason = "this timer has " + (this.#status === "completed" ? "completed" : "been cleared") +
          ". Use restart() to run it again.";
      } else if (this.#autoStarted) {
        // A held timer has still started; say what holds it and what releases it.
        const holds = [];
        const releases = [];
        if (this.#selfHold) {
          holds.push("its own pause()");
          releases.push("resume() releases its own pause");
        }
        if (this[kHeldByGlobal]()) {
          holds.push("the global pause");
          releases.push("resumeAllSuperTimers() ends the global pause");
        }
        const pausedGroups = [...this.#groups].filter((group) => group.isPaused);
        for (const group of pausedGroups) {
          holds.push(group.name === null ? "an unnamed group" : "the group \"" + group.name + "\"");
        }
        if (pausedGroups.length > 0) {
          releases.push("each group's resume() releases its pause");
        }
        const state = holds.length === 0
          ? "it is running"
          : "it is paused by " + holds.join(" and ") + " (" + releases.join("; ") + ")";
        reason = "new already started this timer, and " + state + ". Use " + name +
          ".createStopped() for a timer that waits for start().";
      }
      if (reason !== null && !this.#warnedStart) {
        this.#warnedStart = true;
        warn(name + ".start() was ignored: " + reason);
      }
      return false;
    }

    getPausedBy() {
      const active = this.#status === "running" || this.#status === "paused";
      const groups = active ? [...this.#groups].filter((group) => group.isPaused).map((group) => group.name) : [];
      return Object.freeze({
        self: active && this.#selfHold,
        global: active && this[kHeldByGlobal](),
        groups: Object.freeze(groups),
      });
    }

    pause() {
      if ((this.#status !== "running" && this.#status !== "paused") || this.#selfHold) {
        return false;
      }
      this.#selfHold = true;
      this[kSync]();
      return true;
    }

    resume(options) {
      const ignoreGlobalPause = readBooleanOption(options, "resume()", "ignoreGlobalPause");
      if (this.#status !== "running" && this.#status !== "paused") {
        return false;
      }
      let changed = false;
      if (this.#selfHold) {
        this.#selfHold = false;
        changed = true;
      }
      if (ignoreGlobalPause && this[kHeldByGlobal]()) {
        this.#exemptPauseId = globalPause.pauseId;
        changed = true;
      }
      this[kSync]();
      return changed;
    }

    restart() {
      this.#autoStarted = false;
      this.#selfHold = false;
      this.#token += 1;
      this[kClearNative]();
      this.#startTime = null;
      this.#remainingTime = this.#delay;
      this.#status = "idle";
      this[kStart]();
    }

    clear() {
      this[kClear]();
    }

    [kClear]() {
      this.#selfHold = false;
      this.#token += 1;
      this[kClearNative]();
      this.#startTime = null;
      this.#remainingTime = this.#delay;
      this.#status = "cleared";
      this[kSetActive](false);
    }
  }

  class SuperTimeout extends SuperTimer {
    // Falls back to SuperTimeout when called without its class, e.g. after destructuring.
    static createStopped(callback, delay, ...args) {
      return createStopped(typeof this === "function" ? this : SuperTimeout, callback, delay, args);
    }

    #timeoutID = null;

    constructor(callback, delay, ...args) {
      super(callback, delay, args);
      this[kAutoStart]();
    }

    get [kName]() {
      return "SuperTimeout";
    }

    [kClearNative]() {
      if (this.#timeoutID !== null) {
        clearTimeout(this.#timeoutID);
        this.#timeoutID = null;
      }
    }

    [kSchedule](token, waitMs) {
      this.#timeoutID = setTimeout(() => {
        if (!this[kIsActiveToken](token)) {
          return;
        }
        this.#timeoutID = null;
        this[kComplete]();
      }, waitMs);
    }
  }

  class SuperInterval extends SuperTimer {
    // Falls back to SuperInterval when called without its class, e.g. after destructuring.
    static createStopped(callback, delay, ...args) {
      return createStopped(typeof this === "function" ? this : SuperInterval, callback, delay, args);
    }

    #timeoutID = null;

    constructor(callback, delay, ...args) {
      super(callback, delay, args);
      this[kAutoStart]();
    }

    get [kName]() {
      return "SuperInterval";
    }

    [kClearNative]() {
      if (this.#timeoutID !== null) {
        clearTimeout(this.#timeoutID);
        this.#timeoutID = null;
      }
    }

    // Each tick sets the next one before its callback runs, so a throwing callback stops only that
    // tick, and pause(), clear(), or restart() inside the callback cancel the next one.
    [kSchedule](token, waitMs) {
      const id = setTimeout(() => {
        // Only the latest timeout may tick, even if an older one runs again.
        if (this.#timeoutID !== id || !this[kIsActiveToken](token)) {
          return;
        }
        this[kSchedule](token, this[kBeginTick](now()));
        this[kInvokeCallback]();
      }, waitMs);
      this.#timeoutID = id;
    }
  }

  // A timer without a delay, for supertimeout-extras.js. Its ticks come from a driver:
  //   name                 the name used in warnings
  //   request(tick)        asks for one later call of tick(time), with time on the performance.now() clock, and returns an id
  //   cancel(id)           takes a request back
  //   argument(runningMs)  returns the callback's argument; runningMs is the running time since the last
  //                        tick, without any time spent paused, or null on the first tick after a start
  class DrivenTimer extends SuperTimer {
    #driver;
    #requestID = null;
    #runningSince = 0;
    #runningMs = null;

    constructor(callback, driver) {
      super(callback, NO_DELAY, []);
      this.#driver = driver;
      this[kAutoStart]();
    }

    get [kName]() {
      return this.#driver.name;
    }

    [kStart]() {
      this.#runningMs = null;
      super[kStart]();
    }

    // Called when the timer starts or resumes running, not on every tick.
    [kSchedule](token) {
      this.#runningSince = now();
      this[kRequest](token);
    }

    // Like SuperInterval, each tick requests the next one before its callback runs.
    [kRequest](token) {
      const id = this.#driver.request((time) => {
        if (this.#requestID !== id || !this[kIsActiveToken](token)) {
          return;
        }
        // A tick's time can be slightly before the timer resumed; that is no running time.
        const tickTime = Math.max(time, this.#runningSince);
        const runningMs = this.#runningMs === null ? null : this.#runningMs + tickTime - this.#runningSince;
        this.#runningSince = tickTime;
        this.#runningMs = 0;
        this[kRequest](token);
        this[kInvokeCallback]([this.#driver.argument(runningMs)]);
      });
      this.#requestID = id;
    }

    [kClearNative]() {
      if (this.#requestID === null) {
        return;
      }
      this.#driver.cancel(this.#requestID);
      this.#requestID = null;
      if (this.#runningMs !== null) {
        this.#runningMs += Math.max(0, now() - this.#runningSince);
      }
    }
  }

  // The hook for supertimeout-extras.js. Not a public API: it can change in any release.
  const internals = Object.freeze({
    revision: 1, // changes when the hook does

    // Makes Class inherit from the timers here, so that it can be defined before this file loads.
    adopt(Class) {
      Object.setPrototypeOf(Class.prototype, DrivenTimer.prototype);
    },

    // Class is the adopted class or a subclass of it. The timer starts at once unless stopped is true.
    createTimer(Class, callback, driver, stopped) {
      nextStartsStopped = stopped;
      try {
        return Reflect.construct(DrivenTimer, [callback, driver], Class);
      } finally {
        nextStartsStopped = false;
      }
    },
  });

  // A group is one more hold on each member. It tracks its unfinished timers; a timer remembers its groups.
  class SuperTimerGroup {
    #name;
    #paused = false;
    #timers = new Set(); // running or paused: counted by has() and size
    #idleTimers = new Set(); // not started yet: reached only by clearTimers()
    #pausables = new Set();

    constructor(name = null) {
      if (name !== null && typeof name !== "string") {
        throw new Error("SuperTimerGroup name must be a string or null");
      }
      this.#name = name;
    }

    get name() {
      return this.#name;
    }

    get isPaused() {
      return this.#paused;
    }

    get size() {
      return this.#timers.size + this.#pausables.size;
    }

    // state is "active", "idle", or null when the group should not hold the timer.
    [kTrack](timer, state) {
      this.#timers.delete(timer);
      this.#idleTimers.delete(timer);
      if (state === "active") {
        this.#timers.add(timer);
      } else if (state === "idle") {
        this.#idleTimers.add(timer);
      }
    }

    has(item) {
      return this.#timers.has(item) || this.#pausables.has(item);
    }

    add(item) {
      if (item instanceof SuperTimerGroup) {
        throw new Error("SuperTimerGroup.add() does not accept a group; groups cannot be nested");
      }
      if (item instanceof SuperTimer) {
        return item[kLink](this);
      }
      const foreign = kindInOtherCopy(item);
      if (foreign) {
        throw new Error("SuperTimerGroup.add() does not accept a " + foreign + " from another copy of SuperTimeout-JS");
      }
      if (!isPausable(item)) {
        throw new Error("SuperTimerGroup.add() needs a SuperTimeout, a SuperInterval, or an object with pause() and resume() methods");
      }
      if (this.#pausables.has(item)) {
        return false;
      }
      this.#pausables.add(item);
      pausableRecord(item).groups.add(this);
      const errors = [];
      syncPausable(item, errors);
      throwCollected(errors, "SuperTimerGroup.add()");
      return true;
    }

    // Also forgets the link of a completed or cleared timer, so restart() does not rejoin.
    remove(item) {
      if (item instanceof SuperTimer) {
        return item[kUnlink](this);
      }
      if (!this.#pausables.delete(item)) {
        return false;
      }
      pausableRecords.get(item).groups.delete(this);
      const errors = [];
      syncPausable(item, errors);
      throwCollected(errors, "SuperTimerGroup.remove()");
      return true;
    }

    pause() {
      if (this.#paused) {
        return false;
      }
      this.#paused = true;
      this[kSyncMembers]("SuperTimerGroup.pause()");
      return true;
    }

    resume() {
      if (!this.#paused) {
        return false;
      }
      this.#paused = false;
      this[kSyncMembers]("SuperTimerGroup.resume()");
      return true;
    }

    // Clears the running, paused, and idle timers. They keep their link for restart() unless unlink is true.
    clearTimers(options) {
      const unlink = readBooleanOption(options, "SuperTimerGroup.clearTimers()", "unlink");
      const timers = [...this.#timers, ...this.#idleTimers];
      for (const timer of timers) {
        timer[kClear]();
        if (unlink) {
          timer[kUnlink](this);
        }
      }
      return timers.length;
    }

    [kSyncMembers](caller) {
      for (const timer of [...this.#timers]) {
        timer[kSync]();
      }
      const errors = [];
      for (const item of [...this.#pausables]) {
        syncPausable(item, errors);
      }
      throwCollected(errors, caller);
    }
  }

  // What the other copies call. Like the object that holds it, this shape must stay the same in 2.x.
  const thisCopy = {
    syncTimers() {
      for (const timer of [...activeTimers]) {
        timer[kSync]();
      }
    },

    // The global pause can change only pausables added with subscribeToSuperTimerGlobalPause().
    syncPausables(errors) {
      for (const item of [...globalPausables]) {
        syncPausable(item, errors);
      }
    },

    countActive() {
      return activeTimers.size;
    },

    kindOf(item) {
      return item instanceof SuperTimer ? "timer" : item instanceof SuperTimerGroup ? "group" : null;
    },
  };
  globalPause.copies.add(thisCopy);

  function kindInOtherCopy(item) {
    for (const copy of globalPause.copies) {
      const kind = copy === thisCopy ? null : copy.kindOf(item);
      if (kind) {
        return kind;
      }
    }
    return null;
  }

  function syncAllCopies(caller) {
    const copies = [...globalPause.copies];
    for (const copy of copies) {
      copy.syncTimers();
    }
    const errors = [];
    for (const copy of copies) {
      copy.syncPausables(errors);
    }
    throwCollected(errors, caller);
  }

  function checkNotTimerOrGroup(item, caller) {
    const foreign = kindInOtherCopy(item);
    if (item instanceof SuperTimer || foreign === "timer") {
      throw new Error(caller + " does not accept a timer; timers already follow pauseAllSuperTimers()");
    }
    if (item instanceof SuperTimerGroup || foreign === "group") {
      throw new Error(caller + " does not accept a SuperTimerGroup; pause-all must not release a group's pause");
    }
  }

  function subscribe(item, caller) {
    checkNotTimerOrGroup(item, caller);
    if (!isPausable(item)) {
      throw new Error(caller + " needs an object with pause() and resume() methods");
    }
    const record = pausableRecord(item);
    if (record.global) {
      return false;
    }
    record.global = true;
    globalPausables.add(item);
    const errors = [];
    syncPausable(item, errors);
    throwCollected(errors, caller);
    return true;
  }

  function unsubscribe(item, caller) {
    checkNotTimerOrGroup(item, caller);
    const record = pausableRecords.get(item);
    if (!record || !record.global) {
      return false;
    }
    record.global = false;
    globalPausables.delete(item);
    const errors = [];
    syncPausable(item, errors);
    throwCollected(errors, caller);
    return true;
  }

  function subscribeToSuperTimerGlobalPause(item) {
    return subscribe(item, "subscribeToSuperTimerGlobalPause()");
  }

  function unsubscribeFromSuperTimerGlobalPause(item) {
    return unsubscribe(item, "unsubscribeFromSuperTimerGlobalPause()");
  }

  // Backward-compatible aliases, the names in 2.0
  function addSuperPausable(item) {
    return subscribe(item, "addSuperPausable()");
  }

  function removeSuperPausable(item) {
    return unsubscribe(item, "removeSuperPausable()");
  }

  function pauseAllSuperTimers() {
    if (globalPause.paused) {
      return;
    }
    globalPause.paused = true;
    globalPause.pauseId += 1;
    syncAllCopies("pauseAllSuperTimers()");
  }

  function resumeAllSuperTimers() {
    if (!globalPause.paused) {
      return;
    }
    globalPause.paused = false;
    syncAllCopies("resumeAllSuperTimers()");
  }

  // Backward-compatible alias for resumeAllSuperTimers
  function unpauseAllSuperTimers() {
    resumeAllSuperTimers();
  }

  function isSuperTimerGlobalPauseActive() {
    return globalPause.paused;
  }

  function getActiveSuperTimerCount() {
    let count = 0;
    for (const copy of globalPause.copies) {
      count += copy.countActive();
    }
    return count;
  }

  // build-esm: start globals
  global.SuperTimeout = SuperTimeout;
  global.SuperInterval = SuperInterval;
  global.pauseAllSuperTimers = pauseAllSuperTimers;
  global.resumeAllSuperTimers = resumeAllSuperTimers;
  global.unpauseAllSuperTimers = unpauseAllSuperTimers;
  global.isSuperTimerGlobalPauseActive = isSuperTimerGlobalPauseActive;
  global.getActiveSuperTimerCount = getActiveSuperTimerCount;
  global.SuperTimerGroup = SuperTimerGroup;
  global.subscribeToSuperTimerGlobalPause = subscribeToSuperTimerGlobalPause;
  global.unsubscribeFromSuperTimerGlobalPause = unsubscribeFromSuperTimerGlobalPause;
  global.addSuperPausable = addSuperPausable;
  global.removeSuperPausable = removeSuperPausable;
  Object.defineProperty(global, kLoaded, { value: Object.freeze({ version: VERSION, internals }) });
  // build-esm: end globals
})(globalThis);
