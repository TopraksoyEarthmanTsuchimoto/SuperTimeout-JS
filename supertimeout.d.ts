/*!
 * Type definitions for SuperTimeout-JS 2.1.0-dev
 * Copyright © 2024–2027 Manheart Earthman.
 * Community Source-Available License: https://github.com/TopraksoyEarthmanTsuchimoto/SuperTimeout-JS/blob/main/LICENSE
 */
// Describes the globals that supertimeout.js defines when it is loaded with a <script> tag.
// Keep this file in step with supertimeout.js; types/check.ts checks it.

/** The state of a SuperTimeout or SuperInterval. */
type SuperTimerStatus = "idle" | "running" | "paused" | "cleared" | "completed";

/** Either kind of timer. A type only: there is no `SuperTimer` global at runtime. */
type SuperTimer = SuperTimeout | SuperInterval;

/** A frozen snapshot of what holds a timer paused, from `getPausedBy()`. */
interface SuperTimerPausedBy {
  /** The timer's own `pause()`. */
  readonly self: boolean;
  /** The global pause from `pauseAllSuperTimers()`. */
  readonly global: boolean;
  /** The names of the paused groups holding the timer; `null` for an unnamed group. */
  readonly groups: readonly (string | null)[];
}

interface SuperTimerResumeOptions {
  /** Run through the current global pause. The exception ends with that pause. */
  ignoreGlobalPause?: boolean;
}

interface SuperTimerGroupClearOptions {
  /** Also drop each cleared timer's link to the group, so `restart()` does not rejoin it. */
  unlink?: boolean;
}

/** Anything with `pause()` and `resume()` that groups or the global pause can hold, such as media or a game loop. */
interface SuperPausable {
  pause(): unknown;
  resume(): unknown;
}

/** Callback for a timer: `this` is the timer, and the extra constructor arguments are passed on every call. */
type SuperTimerCallback<Timer, A extends unknown[]> = (this: Timer, ...args: A) => void;

/** What follows the global pause by itself. An interface, so that supertimeout-extras.d.ts can add its frame loop. */
interface SuperGlobalPauseFollowers {
  timeout: SuperTimeout;
  interval: SuperInterval;
}

/**
 * Rejects timers and groups, which the global pause functions throw on, also when they are only one
 * possibility in a union. `any` passes.
 */
type SuperGlobalPausableItem<T> =
  0 extends 1 & T ? T
  : [Extract<T, SuperGlobalPauseFollowers[keyof SuperGlobalPauseFollowers]>] extends [never]
    ? [Extract<T, SuperTimerGroup>] extends [never]
      ? T
      : "Pause-all must not release a group's pause; pass a pausable, not a SuperTimerGroup"
    : "Timers already follow pauseAllSuperTimers(); pass a pausable, not a timer";

/** Rejects groups, which `SuperTimerGroup.add()` throws on, also when they are only one possibility in a union. `any` passes. */
type SuperTimerGroupItem<T> =
  0 extends 1 & T ? T
  : [Extract<T, SuperTimerGroup>] extends [never]
    ? T
    : "SuperTimerGroup.add() does not accept a group; groups cannot be nested";

/** Calls `callback` once after `delay` ms. Starts at once; use `SuperTimeout.createStopped()` to wait for `start()`. */
declare class SuperTimeout<A extends unknown[] = unknown[]> {
  #private;
  /** Creates an idle timeout that waits for `start()`. */
  static createStopped<A extends unknown[]>(
    callback: SuperTimerCallback<SuperTimeout<A>, A>,
    delay: number,
    ...args: A
  ): SuperTimeout<A>;
  /**
   * @param delay Milliseconds, greater than 0 and at most 2147483647.
   * @param args Passed to the callback.
   */
  constructor(callback: SuperTimerCallback<SuperTimeout<A>, A>, delay: number, ...args: A);
  /** The delay in whole milliseconds (rounded up). */
  get delay(): number;
  get status(): SuperTimerStatus;
  /** True while the timer is held paused. */
  get isPaused(): boolean;
  /** Milliseconds left until the next fire, counted down while running; 0 once completed or cleared. */
  get remainingTime(): number;
  /** Starts an idle timer. Returns false, and may warn once, if the timer is not idle. */
  start(): boolean;
  /** Adds the timer's own pause. Returns true if this call changed it. */
  pause(): boolean;
  /** Releases the timer's own pause, and with `{ ignoreGlobalPause: true }` runs through the global pause. Returns true if this call changed anything. */
  resume(options?: SuperTimerResumeOptions): boolean;
  /** Starts over with the full delay, from any state. Releases the timer's own pause. */
  restart(): void;
  /** Stops the timer; `restart()` runs it again. */
  clear(): void;
  /** Says what holds the timer paused. */
  getPausedBy(): SuperTimerPausedBy;
}

/** Calls `callback` every `delay` ms on a drift-corrected schedule. Starts at once; use `SuperInterval.createStopped()` to wait for `start()`. */
declare class SuperInterval<A extends unknown[] = unknown[]> {
  #private;
  /** Creates an idle interval that waits for `start()`. */
  static createStopped<A extends unknown[]>(
    callback: SuperTimerCallback<SuperInterval<A>, A>,
    delay: number,
    ...args: A
  ): SuperInterval<A>;
  /**
   * @param delay Milliseconds, greater than 0 and at most 2147483647.
   * @param args Passed to the callback on every tick.
   */
  constructor(callback: SuperTimerCallback<SuperInterval<A>, A>, delay: number, ...args: A);
  /** The delay in whole milliseconds (rounded up). */
  get delay(): number;
  get status(): SuperTimerStatus;
  /** True while the timer is held paused. */
  get isPaused(): boolean;
  /** Milliseconds left until the next fire, counted down while running; 0 once completed or cleared. */
  get remainingTime(): number;
  /** Starts an idle timer. Returns false, and may warn once, if the timer is not idle. */
  start(): boolean;
  /** Adds the timer's own pause. Returns true if this call changed it. */
  pause(): boolean;
  /** Releases the timer's own pause, and with `{ ignoreGlobalPause: true }` runs through the global pause. Returns true if this call changed anything. */
  resume(options?: SuperTimerResumeOptions): boolean;
  /** Starts over with the full delay, from any state. Releases the timer's own pause. */
  restart(): void;
  /** Stops the timer; `restart()` runs it again. */
  clear(): void;
  /** Says what holds the timer paused. */
  getPausedBy(): SuperTimerPausedBy;
}

/** A named set of timers and pausables that pause and resume together. Its pause is one more hold on each member. */
declare class SuperTimerGroup {
  #private;
  constructor(name?: string | null);
  get name(): string | null;
  get isPaused(): boolean;
  /** Running or paused timers, plus pausables. */
  get size(): number;
  /** True for a running or paused timer, or a pausable, in this group. */
  has(item: SuperTimer | SuperPausable): boolean;
  /** Links a timer (kept through completion and clearing, so `restart()` rejoins) or adds a pausable. Returns true for a new link. */
  add<T extends SuperTimer | SuperPausable>(item: SuperTimerGroupItem<T>): boolean;
  /** Drops a timer's link or a pausable. Returns true if it was linked. */
  remove(item: SuperTimer | SuperPausable): boolean;
  /** Returns true if this call paused the group. */
  pause(): boolean;
  /** Returns true if this call resumed the group. */
  resume(): boolean;
  /** Clears the group's running, paused, and idle timers and returns how many. Links stay unless `{ unlink: true }`. */
  clearTimers(options?: SuperTimerGroupClearOptions): number;
}

/** Starts the global pause, which holds every timer and every pausable subscribed with `subscribeToSuperTimerGlobalPause()`. */
declare function pauseAllSuperTimers(): void;

/** Ends the global pause. Timers paused by their own `pause()` or by a group stay paused. */
declare function resumeAllSuperTimers(): void;

/** Alias of `resumeAllSuperTimers()`. */
declare function unpauseAllSuperTimers(): void;

/**
 * True from `pauseAllSuperTimers()` until `resumeAllSuperTimers()`, whichever copy of the library was
 * called. A timer resumed with `{ ignoreGlobalPause: true }` runs even while this is true.
 */
declare function isSuperTimerGlobalPauseActive(): boolean;

/** The number of running or paused timers, in every copy of the library that shares the global pause. */
declare function getActiveSuperTimerCount(): number;

/**
 * Subscribes an object to the global pause: `pauseAllSuperTimers()` calls its `pause()`, and
 * `resumeAllSuperTimers()` its `resume()`. Returns true if it was not subscribed yet.
 */
declare function subscribeToSuperTimerGlobalPause<T extends SuperPausable>(item: SuperGlobalPausableItem<T>): boolean;

/** Ends an object's subscription to the global pause. Returns true if it was subscribed. */
declare function unsubscribeFromSuperTimerGlobalPause<T extends SuperPausable>(item: SuperGlobalPausableItem<T>): boolean;

/** Alias of `subscribeToSuperTimerGlobalPause()`, its name in 2.0. */
declare function addSuperPausable<T extends SuperPausable>(item: SuperGlobalPausableItem<T>): boolean;

/** Alias of `unsubscribeFromSuperTimerGlobalPause()`, its name in 2.0. */
declare function removeSuperPausable<T extends SuperPausable>(item: SuperGlobalPausableItem<T>): boolean;
