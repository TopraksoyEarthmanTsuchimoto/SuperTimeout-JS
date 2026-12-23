/*!
 * SuperTimeoutExtras 2.1.0-dev
 * Copyright © 2024–2027 Manheart Earthman.
 * Community Source-Available License: https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/main/LICENSE
 */
// SuperTimeoutExtras: an optional browser add-on for supertimeout.js
// Author  : Manheart G. W. Earthman = B. A. Bilgekılınç Topraksoy = 土本 智一勇夫剛志 = محمد سهيل البر الترابي

(function (global) {
  "use strict";

  const VERSION = "2.1.0-dev";

  // build-esm: start load guard
  // If another copy already loaded, keep it so every paused item stays in one set of records.
  const kLoaded = Symbol.for("SuperTimeout-JS extras");
  const loaded = global[kLoaded];
  if (loaded) {
    if (loaded.version !== VERSION && typeof console !== "undefined" && console && typeof console.warn === "function") {
      console.warn("SuperTimeoutExtras " + VERSION + " was loaded after " + loaded.version + "; keeping " + loaded.version + ".");
    }
    return;
  }
  // build-esm: end load guard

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

  // Reads the one option that a class takes, or returns undefined when it is not given.
  // Strict, so a mistyped option throws instead of being ignored.
  function readOption(options, caller, { name, example, isValid, rule }) {
    if (options === undefined) {
      return undefined;
    }
    if (typeof options !== "object" || options === null || Array.isArray(options)) {
      throw new Error(caller + " options must be an object such as { " + name + ": " + example + " }");
    }
    for (const key of Object.keys(options)) {
      if (key !== name) {
        const hint = isNearMiss(key, name) ? " (did you mean " + name + "?)" : "";
        throw new Error(caller + " got an unknown option: " + key + hint);
      }
    }
    if (!(name in options)) {
      return undefined;
    }
    const value = options[name];
    if (!isValid(value)) {
      throw new Error(caller + " option " + name + " must be " + rule);
    }
    return value;
  }

  function readRefusalCallback(options, caller) {
    const callback = readOption(options, caller, {
      name: "onResumeRefused",
      example: "showTapToContinue",
      isValid: (value) => typeof value === "function",
      rule: "a function",
    });
    return callback === undefined ? null : callback;
  }

  function requirePage(caller) {
    if (typeof global.document === "undefined") {
      throw new Error(caller + " works only on a web page, not in a Web Worker or in Node");
    }
  }

  // The animation-play-state values that can apply to a CSS animation: one, or several when its
  // name is listed more than once. The browser repeats a list that is shorter than the names.
  function cssPlayStates(animation) {
    const effect = animation.effect;
    if (animation.animationName === undefined || !effect || !effect.target) {
      return [];
    }
    const style = global.getComputedStyle(effect.target, effect.pseudoElement);
    const names = style.animationName.split(", ");
    const states = style.animationPlayState.split(", ");
    const values = names.map((_, i) => states[i % states.length]);
    const own = values.filter((_, i) => names[i] === animation.animationName);
    return own.length > 0 ? own : values;
  }

  // Browsers can start an AudioContext late: when suspend() closely follows resume(), the resume()
  // may take effect last. For this long, such a start is taken as this add-on's own, not the app's.
  const LATE_RESUME_MS = 1000;

  // Each kind of item: how to pause and resume it, and how to tell that something else changed it
  // since. Events can arrive late, from before the pause, so an event alone proves nothing.
  const MEDIA = {
    kind: "media",
    events: ["play", "emptied"],
    isPlaying: (element) => !element.paused && !element.ended && !element.error,
    pause: (element) => element.pause(),
    resume: (element) => element.play(),
    remember: (element) => ({
      src: element.src,
      srcObject: element.srcObject,
      loading: element.readyState === 0, // its "emptied" event may still be on the way
    }),
    isAsLeft: (element, { memory }, event) => element.paused && !element.ended &&
      element.src === memory.src && element.srcObject === memory.srcObject &&
      (memory.loading || (element.readyState > 0 && (event === undefined || event.type !== "emptied"))),
  };

  const SVG = {
    kind: "animation",
    events: [],
    isPlaying: (svg) => !svg.animationsPaused(),
    pause: (svg) => svg.pauseAnimations(),
    resume: (svg) => svg.unpauseAnimations(),
    remember: () => null,
    isAsLeft: (svg) => svg.animationsPaused(),
  };

  const ANIMATION = {
    kind: "animation",
    events: ["finish", "cancel"],
    isPlaying: (animation) => animation.playState === "running",
    pause: (animation) => animation.pause(),
    resume: (animation) => animation.play(),
    remember: cssPlayStates,
    // After pause(), CSS no longer controls the animation, so a CSS pause shows only in the style.
    isAsLeft(animation, { memory }) {
      if (animation.playState !== "paused") {
        return false;
      }
      const states = cssPlayStates(animation);
      return !states.some((state, i) => state === "paused" && (states.length !== memory.length || memory[i] !== "paused"));
    },
  };

  const AUDIO_CONTEXT = {
    kind: "audio-context",
    events: ["statechange"],
    isPlaying: (context) => context.state === "running",
    pause: (context) => context.suspend(),
    resume: (context) => context.resume(),
    remember: () => null,
    // Until suspend() settles, the state may still read "running".
    isAsLeft: (context, { pauseSettled, lateResumeUntil }) => context.state === "suspended" ||
      (context.state === "running" && (!pauseSettled || global.performance.now() < lateResumeUntil)),
  };

  // One record per item that this add-on has paused or is resuming, however many pausables hold it.
  // A new record replaces the old one on every pause, so results of an older attempt are ignored.
  const records = new WeakMap();

  function stopListening(item, record) {
    for (const type of record.kind.events) {
      item.removeEventListener(type, record.onEvent);
    }
  }

  function forget(item, record) {
    stopListening(item, record);
    if (records.get(item) === record) {
      records.delete(item);
    }
  }

  function whenSettled(result, onSuccess, onFailure) {
    if (result && typeof result.then === "function") {
      result.then(onSuccess, onFailure);
    } else {
      onSuccess();
    }
  }

  function isComingBack(record) {
    return !record.cameBack && (!record.resumeSettled || global.performance.now() < record.resumedAt + LATE_RESUME_MS);
  }

  // Pauses the item if it is playing, or joins the pause that already holds it.
  // Returns whether holder now holds the item.
  function hold(item, kind, holder) {
    let record = records.get(item);
    if (record !== undefined && !record.resuming && !kind.isAsLeft(item, record)) {
      forget(item, record); // changed since the first pause, perhaps with no event to say so
      record = undefined;
    }
    if (record === undefined || record.resuming) {
      // A resume that has not taken effect yet counts as playing. One that had is judged by the item.
      const playing = kind.isPlaying(item) || (record !== undefined && isComingBack(record));
      if (!playing) {
        if (record !== undefined) {
          forget(item, record);
        }
        return false;
      }
      record = pauseItem(item, kind, record);
    }
    record.holders.add(holder);
    record.handed = record.handed || holder.handed;
    if (holder.onResumeRefused !== null) {
      record.callbacks.add(holder.onResumeRefused);
    }
    return true;
  }

  function askToPause(item, record) {
    record.pauseSettled = false;
    whenSettled(record.kind.pause(item), () => { record.pauseSettled = true; }, () => forget(item, record));
  }

  // previous is the record of a resume that this pause overtakes, if there is one.
  function pauseItem(item, kind, previous) {
    const record = {
      kind,
      holders: new Set(),
      handed: previous !== undefined && previous.handed, // held by an adapter, not only found by a scan
      callbacks: previous !== undefined ? previous.callbacks : new Set(),
      memory: kind.remember(item),
      pauseSettled: false,
      lateResumeUntil: previous !== undefined ? global.performance.now() + LATE_RESUME_MS : 0,
      resuming: false,
      resumedAt: 0,
      resumeSettled: false,
      cameBack: false, // whether the item was already playing again right after resume was called
      onEvent(event) {
        if (record.resuming) {
          if (item.state !== "suspended") {
            forget(item, record); // the AudioContext runs again, or was closed
          }
        } else if (!kind.isAsLeft(item, record, event)) {
          forget(item, record);
        } else if (item.state === "running" && record.pauseSettled) {
          askToPause(item, record); // an earlier resume() took effect late
        }
      },
    };
    askToPause(item, record);
    records.set(item, record);
    if (previous !== undefined) {
      stopListening(item, previous);
    }
    for (const type of kind.events) {
      item.addEventListener(type, record.onEvent);
    }
    return record;
  }

  // Resumes the item when its last holder lets go, but only if it still looks as it was left.
  function release(item, holder) {
    const record = records.get(item);
    if (record === undefined || !record.holders.delete(holder) || record.holders.size > 0) {
      return;
    }
    const inPage = record.handed || item.isConnected !== false;
    if (!inPage || !record.kind.isAsLeft(item, record)) {
      forget(item, record);
      return;
    }
    if (record.kind !== AUDIO_CONTEXT) {
      stopListening(item, record);
    }
    record.resuming = true;
    record.resumedAt = global.performance.now();
    let result;
    try {
      result = record.kind.resume(item);
    } catch (error) {
      result = Promise.reject(error);
    }
    record.cameBack = record.pauseSettled && record.kind.isPlaying(item);
    whenSettled(result, () => {
      record.resumeSettled = true;
      // An AudioContext's promise can settle before the sound is back, so its event decides.
      if (record.kind !== AUDIO_CONTEXT) {
        forget(item, record);
      }
    }, (error) => {
      if (records.get(item) !== record) {
        return; // a newer pause replaced this attempt
      }
      forget(item, record);
      // Something else interrupted it or closed it, which is not a refusal.
      if ((error && error.name === "AbortError") || item.state === "closed") {
        return;
      }
      for (const callback of record.callbacks) {
        try {
          callback({ item, kind: record.kind.kind, error });
        } catch (callbackError) {
          setTimeout(() => { throw callbackError; }, 0); // reported like any uncaught error
        }
      }
    });
  }

  // Holds the items find() returns while it is paused. One odd item must not stop the others.
  class ItemsPausable {
    #find;
    #holder;
    #held = null;

    constructor(find, onResumeRefused, handed) {
      this.#find = find;
      this.#holder = { onResumeRefused, handed };
    }

    pause() {
      if (this.#held !== null) {
        return false;
      }
      this.#held = [];
      for (const [kind, items] of this.#find()) {
        for (const item of items) {
          try {
            if (hold(item, kind, this.#holder)) {
              this.#held.push(item);
            }
          } catch (error) {
            // It cannot be paused, so it is left alone.
          }
        }
      }
      return true;
    }

    resume() {
      if (this.#held === null) {
        return false;
      }
      const held = this.#held;
      this.#held = null;
      for (const item of held) {
        try {
          release(item, this.#holder);
        } catch (error) {
          // It cannot be checked any more, so it stays as it is.
        }
      }
      return true;
    }
  }

  // Finds what is playing when it is paused: media elements, SVG animations, and everything
  // document.getAnimations() lists. speechSynthesis is left alone on purpose: on Android, pausing
  // it ends the speech.
  class AllMediaAndAnimationsPausable extends ItemsPausable {
    constructor(options) {
      const name = "AllMediaAndAnimationsPausable";
      requirePage(name);
      super(() => [
        [MEDIA, document.querySelectorAll("audio, video")],
        // Nested <svg> elements too: in Chrome each has its own clock. In Firefox they share the
        // outer one's, and read as paused by the time they are reached.
        [SVG, document.querySelectorAll("svg")],
        [ANIMATION, typeof document.getAnimations === "function" ? document.getAnimations() : []],
      ], readRefusalCallback(options, name), false);
    }
  }

  class MediaPausable extends ItemsPausable {
    constructor(element, options) {
      const name = "MediaPausable";
      requirePage(name);
      if (typeof element !== "object" || element === null || typeof element.paused !== "boolean" ||
          typeof element.play !== "function" || typeof element.pause !== "function" ||
          typeof element.addEventListener !== "function") {
        throw new Error(name + " needs an <audio> or <video> element");
      }
      super(() => [[MEDIA, [element]]], readRefusalCallback(options, name), true);
    }
  }

  class AudioContextPausable extends ItemsPausable {
    constructor(context, options) {
      const name = "AudioContextPausable";
      requirePage(name);
      // close() tells it from an OfflineAudioContext, which cannot be paused like this.
      if (typeof context !== "object" || context === null || typeof context.state !== "string" ||
          typeof context.suspend !== "function" || typeof context.resume !== "function" ||
          typeof context.close !== "function" || typeof context.addEventListener !== "function") {
        throw new Error(name + " needs an AudioContext");
      }
      super(() => [[AUDIO_CONTEXT, [context]]], readRefusalCallback(options, name), true);
    }
  }

  // FrameLoop is a real super timer, built through the internal hook on the core's load marker.
  // The core is looked up when the first loop is created, so the two files can load in any order.
  const CORE_HOOK_REVISION = 1;
  const DEFAULT_MAX_DELTA_MS = 100;
  let core = null;

  function getCore() {
    if (core === null) {
      // build-esm: start core hook
      const marker = global[Symbol.for("SuperTimeout-JS")];
      // build-esm: end core hook
      if (marker === undefined) {
        throw new Error("FrameLoop needs supertimeout.js, which is not loaded");
      }
      if (marker.internals === undefined || marker.internals.revision !== CORE_HOOK_REVISION) {
        throw new Error("FrameLoop " + VERSION + " does not work with supertimeout.js " + marker.version +
          "; load the same version of both files");
      }
      core = marker.internals;
      core.adopt(FrameLoop);
    }
    return core;
  }

  // The core compares frame times with performance.now(). In Chrome 106's workers, frame times count
  // from when the device started instead. If the two are far apart, this is what to add to a frame time:
  // the smallest difference seen, because a callback runs a little after its frame's time.
  const OTHER_CLOCK_MS = 1000;
  let clockShift = 0;

  function onPerformanceClock(frameTime) {
    const difference = global.performance.now() - frameTime;
    if (Math.abs(difference - clockShift) > OTHER_CLOCK_MS || (clockShift !== 0 && difference < clockShift)) {
      clockShift = difference;
    }
    return frameTime + clockShift;
  }

  let framesWork = false;

  function requireFrames() {
    for (const name of ["requestAnimationFrame", "cancelAnimationFrame"]) {
      if (typeof global[name] !== "function") {
        throw new Error("FrameLoop needs " + name + "(), which does not exist here");
      }
    }
    if (!framesWork) {
      // In a worker started by another worker, Chrome has the function, but it throws.
      try {
        global.cancelAnimationFrame(global.requestAnimationFrame(() => {}));
      } catch (error) {
        throw new Error("FrameLoop needs requestAnimationFrame(), which does not work here: " + error.message);
      }
      framesWork = true;
    }
  }

  // Set only while createStopped() runs the constructor; the constructor consumes it first.
  let nextStartsStopped = false;

  // Experimental. Calls callback(frame) on every animation frame, on a page or in a dedicated Web Worker.
  // Its pause(), resume(), start(), restart(), clear(), status, and the rest come from the core.
  class FrameLoop {
    // Falls back to FrameLoop when called without its class, e.g. after destructuring.
    static createStopped(callback, options) {
      nextStartsStopped = true;
      try {
        return new (typeof this === "function" ? this : FrameLoop)(callback, options);
      } finally {
        nextStartsStopped = false;
      }
    }

    constructor(callback, options) {
      const stopped = nextStartsStopped;
      nextStartsStopped = false;
      if (typeof callback !== "function") {
        throw new Error("FrameLoop needs a callback function");
      }
      const maxDeltaOption = readOption(options, "FrameLoop", {
        name: "maxDelta",
        example: "50",
        isValid: (value) => typeof value === "number" && value > 0,
        rule: "a positive number of milliseconds, or Infinity",
      });
      const maxDelta = maxDeltaOption === undefined ? DEFAULT_MAX_DELTA_MS : maxDeltaOption;
      requireFrames();

      let runTime = 0;
      return getCore().createTimer(new.target, callback, {
        name: "FrameLoop",
        request: (tick) => global.requestAnimationFrame((time) => tick(onPerformanceClock(time))),
        cancel: (id) => global.cancelAnimationFrame(id),
        // runningMs leaves out every pause, and is null on the first frame after a start.
        argument(runningMs) {
          const delta = runningMs === null ? 0 : Math.min(runningMs, maxDelta);
          runTime = runningMs === null ? 0 : runTime + delta;
          return { delta, runTime };
        },
      }, stopped);
    }
  }

  // build-esm: start globals
  global.SuperTimeoutExtras = Object.freeze({
    AllMediaAndAnimationsPausable,
    MediaPausable,
    AudioContextPausable,
    FrameLoop,
  });
  Object.defineProperty(global, kLoaded, { value: Object.freeze({ version: VERSION }) });
  // build-esm: end globals
})(globalThis);
