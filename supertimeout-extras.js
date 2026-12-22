// SuperTimeoutExtras: an optional browser add-on for supertimeout.js
// version : 2.1.0-dev
// author  : Manheart G. W. Earthman = B. A. Bilgekılınç Topraksoy = 土本 智一勇夫剛志 = محمد سهيل البر الترابي
// license : Community Source-Available License (see LICENSE)

(function (global) {
  "use strict";

  const VERSION = "2.1.0-dev";

  // If another copy already loaded, keep it so every paused item stays in one set of records.
  const kLoaded = Symbol.for("SuperTimeout-JS extras");
  const loaded = global[kLoaded];
  if (loaded) {
    if (loaded.version !== VERSION && typeof console !== "undefined" && console && typeof console.warn === "function") {
      console.warn("SuperTimeoutExtras " + VERSION + " was loaded after " + loaded.version + "; keeping " + loaded.version + ".");
    }
    return;
  }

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

  // Strict, so a mistyped option throws instead of being ignored.
  function readRefusalCallback(options, caller) {
    const name = "onResumeRefused";
    if (options === undefined) {
      return null;
    }
    if (typeof options !== "object" || options === null || Array.isArray(options)) {
      throw new Error(caller + " options must be an object such as { " + name + ": showTapToContinue }");
    }
    for (const key of Object.keys(options)) {
      if (key !== name) {
        const hint = isNearMiss(key, name) ? " (did you mean " + name + "?)" : "";
        throw new Error(caller + " got an unknown option: " + key + hint);
      }
    }
    if (!(name in options)) {
      return null;
    }
    const callback = options[name];
    if (typeof callback !== "function") {
      throw new Error(caller + " option " + name + " must be a function");
    }
    return callback;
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

  global.SuperTimeoutExtras = Object.freeze({
    AllMediaAndAnimationsPausable,
    MediaPausable,
    AudioContextPausable,
  });
  Object.defineProperty(global, kLoaded, { value: Object.freeze({ version: VERSION }) });
})(globalThis);
