/*!
 * Type definitions for SuperTimeoutExtras 2.1.0-dev
 * Copyright © 2024–2027 Manheart Earthman.
 * Community Source-Available License: https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/main/LICENSE
 */
// Describes the global that supertimeout-extras.js defines when it is loaded with a <script> tag
// or importScripts(). Keep this file in step with supertimeout-extras.js; types/check-extras.ts checks it.

/// <reference path="./supertimeout.d.ts" />

/** `FrameLoop` follows the global pause by itself, so the functions that subscribe to it reject one. */
interface SuperGlobalPauseFollowers {
  frameLoop: SuperTimeoutExtras.FrameLoop;
}

/** Optional browser add-on for supertimeout.js. */
declare namespace SuperTimeoutExtras {
  // The browser's own types where TypeScript knows them ("dom" in "lib"), so that this file also
  // works in a Web Worker project, which has only "webworker".
  type MediaElement = typeof globalThis extends { HTMLMediaElement: { prototype: infer T } } ? T : MediaElementLike;
  type AnimationItem =
    | (typeof globalThis extends { Animation: { prototype: infer T } } ? T : object)
    | (typeof globalThis extends { SVGSVGElement: { prototype: infer T } } ? T : object);

  /** What `MediaPausable` needs: an `<audio>` or `<video>` element, also one from another window. */
  interface MediaElementLike {
    readonly paused: boolean;
    play(): unknown;
    pause(): unknown;
    addEventListener(type: string, listener: (event: any) => void): void;
  }

  /** What `AudioContextPausable` needs: an `AudioContext`, but not an `OfflineAudioContext`. */
  interface AudioContextLike {
    readonly state: string;
    suspend(): Promise<void>;
    resume(): Promise<void>;
    close(): Promise<void>;
    addEventListener(type: string, listener: (event: any) => void): void;
  }

  /** Tells what the browser refused to resume, and why. */
  interface ResumeRefusal<Kind extends "media" | "audio-context" | "animation", Item> {
    readonly item: Item;
    readonly kind: Kind;
    readonly error: unknown;
  }

  interface ResumeRefusedOptions<Refusal> {
    /**
     * Called when the browser refuses to resume an item, for example a sound before the user has
     * tapped the page. The item stays paused, and a later resume leaves it alone.
     */
    onResumeRefused?: (refusal: Refusal) => void;
  }

  /**
   * A pausable that finds what is playing on the page each time it is paused: `<audio>` and `<video>`
   * elements, CSS animations and transitions, `element.animate()` animations, and SVG animations.
   * Give it to `subscribeToSuperTimerGlobalPause()` or `group.add()`.
   */
  class AllMediaAndAnimationsPausable {
    #private;
    constructor(options?: ResumeRefusedOptions<ResumeRefusal<"media", MediaElement> | ResumeRefusal<"animation", AnimationItem>>);
    /** Pauses what is playing now. Returns true if this pausable was not paused yet. */
    pause(): boolean;
    /** Resumes what `pause()` paused, except what changed since. Returns true if this pausable was paused. */
    resume(): boolean;
  }

  /** A pausable for one `<audio>` or `<video>` element, in the page or not. */
  class MediaPausable<Element extends MediaElementLike = MediaElement> {
    #private;
    constructor(element: Element, options?: ResumeRefusedOptions<ResumeRefusal<"media", Element>>);
    /** Pauses the element if it is playing. Returns true if this pausable was not paused yet. */
    pause(): boolean;
    /** Plays the element if `pause()` paused it and nothing changed since. Returns true if this pausable was paused. */
    resume(): boolean;
  }

  /** A pausable for one `AudioContext`. */
  class AudioContextPausable<Context extends AudioContextLike = AudioContextLike> {
    #private;
    constructor(context: Context, options?: ResumeRefusedOptions<ResumeRefusal<"audio-context", Context>>);
    /** Suspends the context if it is running. Returns true if this pausable was not paused yet. */
    pause(): boolean;
    /** Resumes the context if `pause()` suspended it and nothing changed since. Returns true if this pausable was paused. */
    resume(): boolean;
  }

  /** What a `FrameLoop` passes to its callback. A new object on every frame. */
  interface Frame {
    /** Milliseconds since the last frame, without any paused time, and at most `maxDelta`. 0 on the first frame. */
    readonly delta: number;
    /** The sum of every `delta` since the loop started or restarted, in milliseconds. */
    readonly runTime: number;
  }

  interface FrameLoopOptions {
    /** The largest `frame.delta`, in milliseconds. 100 if left out; `Infinity` for no limit. */
    maxDelta?: number;
  }

  /** Callback for a `FrameLoop`: `this` is the loop. */
  type FrameLoopCallback = (this: FrameLoop, frame: Frame) => void;

  /**
   * Calls `callback` on every animation frame, on a page or in a dedicated Web Worker. It is a super
   * timer without a delay: it follows the global pause and its groups by itself. Needs supertimeout.js.
   * Starts at once; use `FrameLoop.createStopped()` to wait for `start()`.
   * @experimental Its names and behavior may change in a minor release (2.x).
   */
  class FrameLoop {
    #private;
    /** Creates an idle loop that waits for `start()`. */
    static createStopped(callback: FrameLoopCallback, options?: FrameLoopOptions): FrameLoop;
    constructor(callback: FrameLoopCallback, options?: FrameLoopOptions);
    get status(): SuperTimerStatus;
    /** True while the loop is held paused. */
    get isPaused(): boolean;
    /** Starts an idle loop. Returns false, and may warn once, if the loop is not idle. */
    start(): boolean;
    /** Adds the loop's own pause. Returns true if this call changed it. */
    pause(): boolean;
    /** Releases the loop's own pause, and with `{ ignoreGlobalPause: true }` runs through the global pause. Returns true if this call changed anything. */
    resume(options?: SuperTimerResumeOptions): boolean;
    /** Starts over with `delta` and `runTime` at 0, from any state. Releases the loop's own pause. */
    restart(): void;
    /** Stops the loop; `restart()` runs it again. */
    clear(): void;
    /** Says what holds the loop paused. */
    getPausedBy(): SuperTimerPausedBy;
  }
}
