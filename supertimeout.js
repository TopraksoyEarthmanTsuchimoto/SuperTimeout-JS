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
  const kOnTickFinally = Symbol("onTickFinally");
  const kOnCatchupFinally = Symbol("onCatchupFinally");
  const kGetDelay = Symbol("getDelay");
  const kAutoStart = Symbol("autoStart");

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
      this[kSchedule](false, this.#token, this.#remainingTime);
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

    [kOnTickFinally](token, tickStartTime) {
      // Native setInterval times the next tick from when this one started, even if the callback was slow or threw.
      if (this.#status === "running" && this.#token === token) {
        this.#startTime = tickStartTime;
        this.#remainingTime = this.#delay;
      }
    }

    [kOnCatchupFinally](token) {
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
      if (this.#status === "completed") {
        reason = "it has completed; use restart() to run it again";
      } else if (this.#status === "cleared") {
        reason = "it has been cleared; use restart() to run it again";
      } else if (this.#autoStarted) {
        reason = "it is already " + this.#status + ": timers made with new start at once. Use " +
          name + ".createStopped() for a timer that waits for start()";
      }
      if (reason !== null && !this.#warnedStart) {
        this.#warnedStart = true;
        warn(name + ".start() was ignored because " + reason + ".");
      }
      return false;
    }

    pause() {
      if (this.#status !== "running") {
        return false;
      }

      this[kClearNative]();
      // Clamp to [0, delay]; 0 means due immediately (fires on next macrotask when resumed).
      this.#remainingTime = this.remainingTime;
      this.#status = "paused";
      return true;
    }

    resume() {
      if (this.#status !== "paused") {
        return false;
      }

      this.#token += 1;
      this.#status = "running";
      this.#startTime = now();
      this[kSchedule](true, this.#token, this.#remainingTime);
      return true;
    }

    restart() {
      this.#autoStarted = false;
      this.#token += 1;
      this[kClearNative]();
      this.#startTime = null;
      this.#remainingTime = this.#delay;
      this.#status = "idle";
      this[kStart]();
    }

    clear() {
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
          try {
            this[kInvokeCallback]();
          } finally {
            this[kOnCatchupFinally](token);
          }
        }, waitMs);
        return;
      }

      this.#intervalID = setInterval(() => {
        if (!this[kIsActiveToken](token)) {
          return;
        }
        const tickStartTime = now();
        try {
          this[kInvokeCallback]();
        } finally {
          this[kOnTickFinally](token, tickStartTime);
        }
      }, this[kGetDelay]());
    }
  }

  function pauseAllSuperTimers() {
    for (const timer of [...activeTimers]) {
      timer.pause();
    }
  }

  function resumeAllSuperTimers() {
    for (const timer of [...activeTimers]) {
      timer.resume();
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
