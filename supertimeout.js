// SuperTimeout and SuperInterval
// version : 2.0.0-dev
// author  : Manheart G. W. Earthman = B. A. Bilgekılınç Topraksoy = 土本 智一勇夫剛志 = محمد سهيل البر الترابي
// license : Community Source-Available License (see LICENSE)
// supertimeout.js was created during the development of https://speakworldlanguages.app

(function (global) {
  "use strict";

  const VERSION = "2.0.0-dev";

  function warn(message) {
    if (typeof console !== "undefined" && console && typeof console.warn === "function") {
      console.warn(message);
    }
  }

  // If another copy already loaded, keep it so every timer stays in one registry.
  const kLoaded = Symbol.for("SuperTimeout-JS");
  const loaded = global[kLoaded];
  if (loaded) {
    if (loaded.version !== VERSION) {
      warn("SuperTimeout-JS " + VERSION + " was loaded after " + loaded.version + "; keeping " + loaded.version + ".");
    }
    return;
  }

  const MAX_DELAY_MS = 2147483647; // 32-bit signed int limit used by native setTimeout/setInterval
  const activeTimers = new Set();

  // The global pause lasts from pauseAllSuperTimers() until resumeAllSuperTimers().
  // Each global pause gets a new id, so a timer's ignoreGlobalPause exception ends with it.
  let globalPaused = false;
  let globalPauseId = 0;

  function readResumeOptions(options) {
    if (options === undefined) {
      return false;
    }
    if (typeof options !== "object" || options === null || Array.isArray(options)) {
      throw new Error("resume() options must be an object such as { ignoreGlobalPause: true }");
    }
    for (const key of Object.keys(options)) {
      if (key !== "ignoreGlobalPause") {
        throw new Error("resume() got an unknown option: " + key);
      }
    }
    if (!("ignoreGlobalPause" in options)) {
      return false;
    }
    if (typeof options.ignoreGlobalPause !== "boolean") {
      throw new Error("resume() option ignoreGlobalPause must be true or false");
    }
    return options.ignoreGlobalPause;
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
  const kBeginPeriodAfterCatchup = Symbol("beginPeriodAfterCatchup");
  const kGetDelay = Symbol("getDelay");
  const kAutoStart = Symbol("autoStart");
  const kSync = Symbol("sync");
  const kHeldByGlobal = Symbol("heldByGlobal");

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

    constructor(callback, delay, args) {
      this.#createdStopped = nextStartsStopped;
      nextStartsStopped = false;
      if (typeof callback !== "function") {
        throw new Error("SuperTimer needs a valid callback function");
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

      this.#callback = callback;
      this.#args = args;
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
      activeTimers.add(this);
      if (this.#selfHold || this[kHeldByGlobal]()) {
        this.#status = "paused";
        return;
      }
      this[kSchedule](false, this.#token, this.#remainingTime);
    }

    [kHeldByGlobal]() {
      return globalPaused && this.#exemptPauseId !== globalPauseId;
    }

    // Brings the native timer in line with the holds: paused while any source holds it, running otherwise.
    [kSync]() {
      const held = this.#selfHold || this[kHeldByGlobal]();
      if (this.#status === "running" && held) {
        this[kClearNative]();
        // Clamp to [0, delay]; 0 means due immediately (fires on next macrotask when resumed).
        this.#remainingTime = this.remainingTime;
        this.#status = "paused";
      } else if (this.#status === "paused" && !held) {
        this.#token += 1;
        this.#status = "running";
        this.#startTime = now();
        this[kSchedule](true, this.#token, this.#remainingTime);
      }
    }

    [kAutoStart]() {
      if (!this.#createdStopped) {
        this[kStart]();
        this.#autoStarted = true;
      }
    }

    [kGetDelay]() {
      return this.#delay;
    }

    [kIsActiveToken](token) {
      return this.#status === "running" && this.#token === token;
    }

    [kInvokeCallback]() {
      this.#callback.apply(this, this.#args);
    }

    [kComplete]() {
      this.#remainingTime = 0;
      this.#status = "completed";
      // Delist before invoking callback so a callback calling restart() re-enlists cleanly.
      activeTimers.delete(this);
      this.#callback.apply(this, this.#args);
    }

    // Runs before the callback, so the callback already sees the new period (native setInterval
    // also times the next tick from when this one starts).
    [kBeginTick](token, tickStartTime) {
      if (this.#status === "running" && this.#token === token) {
        this.#startTime = tickStartTime;
        this.#remainingTime = this.#delay;
      }
    }

    // Runs before the catch-up callback and starts the regular native interval from this moment.
    [kBeginPeriodAfterCatchup](token) {
      if (this.#status === "running" && this.#token === token) {
        this.#token += 1;
        this.#remainingTime = this.#delay;
        this.#startTime = now();
        this[kSchedule](false, this.#token, this.#delay);
      }
    }

    start() {
      if (this.#status === "idle") {
        this.#autoStarted = false;
        this[kStart]();
        return true;
      }

      // Warn only where the call is probably a mistake, at most once per timer.
      const name = this instanceof SuperInterval ? "SuperInterval" : "SuperTimeout";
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
      return Object.freeze({
        self: active && this.#selfHold,
        global: active && this[kHeldByGlobal](),
        groups: Object.freeze([]),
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
      const ignoreGlobalPause = readResumeOptions(options);
      if (this.#status !== "running" && this.#status !== "paused") {
        return false;
      }
      let changed = false;
      if (this.#selfHold) {
        this.#selfHold = false;
        changed = true;
      }
      if (ignoreGlobalPause && this[kHeldByGlobal]()) {
        this.#exemptPauseId = globalPauseId;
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
      this.#selfHold = false;
      this.#token += 1;
      this[kClearNative]();
      this.#startTime = null;
      this.#remainingTime = this.#delay;
      this.#status = "cleared";
      activeTimers.delete(this);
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

    [kClearNative]() {
      if (this.#timeoutID !== null) {
        clearTimeout(this.#timeoutID);
        this.#timeoutID = null;
      }
    }

    [kSchedule](_isResume, token, waitMs) {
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
    #intervalID = null;

    constructor(callback, delay, ...args) {
      super(callback, delay, args);
      this[kAutoStart]();
    }

    [kClearNative]() {
      if (this.#timeoutID !== null) {
        clearTimeout(this.#timeoutID);
        this.#timeoutID = null;
      }
      if (this.#intervalID !== null) {
        clearInterval(this.#intervalID);
        this.#intervalID = null;
      }
    }

    [kSchedule](isResume, token, waitMs) {
      if (isResume) {
        this.#timeoutID = setTimeout(() => {
          if (!this[kIsActiveToken](token)) {
            return;
          }
          this.#timeoutID = null;
          this[kBeginPeriodAfterCatchup](token);
          this[kInvokeCallback]();
        }, waitMs);
        return;
      }

      this.#intervalID = setInterval(() => {
        if (!this[kIsActiveToken](token)) {
          return;
        }
        this[kBeginTick](token, now());
        this[kInvokeCallback]();
      }, this[kGetDelay]());
    }
  }

  function pauseAllSuperTimers() {
    if (globalPaused) {
      return;
    }
    globalPaused = true;
    globalPauseId += 1;
    for (const timer of [...activeTimers]) {
      timer[kSync]();
    }
  }

  function resumeAllSuperTimers() {
    if (!globalPaused) {
      return;
    }
    globalPaused = false;
    for (const timer of [...activeTimers]) {
      timer[kSync]();
    }
  }

  // Backward-compatible alias for resumeAllSuperTimers
  function unpauseAllSuperTimers() {
    resumeAllSuperTimers();
  }

  function getActiveSuperTimerCount() {
    return activeTimers.size;
  }

  global.SuperTimeout = SuperTimeout;
  global.SuperInterval = SuperInterval;
  global.pauseAllSuperTimers = pauseAllSuperTimers;
  global.resumeAllSuperTimers = resumeAllSuperTimers;
  global.unpauseAllSuperTimers = unpauseAllSuperTimers;
  global.getActiveSuperTimerCount = getActiveSuperTimerCount;
  Object.defineProperty(global, kLoaded, { value: Object.freeze({ version: VERSION }) });
})(globalThis);
