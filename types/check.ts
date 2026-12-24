// Compile-time checks for supertimeout.d.ts. Nothing here runs; the TypeScript compiler only checks it.
// Each @ts-expect-error line must fail to compile; every other line must compile.
// Run these four commands, then the same four with typescript@4.9 in place of typescript (the current
// release). npx downloads TypeScript into npm's cache, nothing into the repository.
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020 types/check.ts
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020,dom types/check.ts
//   npx -y -p typescript tsc --noEmit --strict --exactOptionalPropertyTypes --target es2020 --lib es2020 types/check.ts
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020,dom supertimeout.d.ts
// They check without the browser's names, beside them (lib.dom), with exactOptionalPropertyTypes on,
// and the declaration file on its own.

/// <reference path="../supertimeout.d.ts" />

type Equals<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;

// Constructors and callbacks
const plain = new SuperTimeout(() => {}, 100);
const withArgs = new SuperTimeout((n: number, s: string) => {}, 100, 1, "a");
new SuperTimeout((n, s) => { const a: number = n; const b: string = s; }, 100, 1, "a");
new SuperTimeout((n: number) => {}, 100, 1);
// @ts-expect-error the extra argument does not match the callback
new SuperTimeout((n: number) => {}, 100, "x");
// @ts-expect-error the callback needs an argument that is not given
new SuperTimeout((n: number) => {}, 100);
// @ts-expect-error the callback must be a function
new SuperTimeout("tick()", 100);
// @ts-expect-error the delay must be a number
new SuperTimeout(() => {}, "100");
new SuperTimeout(() => 5, 100);

// `this` is the timer
new SuperTimeout(function () { const self: SuperTimeout = this; self.clear(); }, 100);
new SuperInterval(function () { this.pause(); }, 100);
// @ts-expect-error timers have no tick() method
new SuperTimeout(function () { this.tick(); }, 100);

// createStopped, also taken off its class
const idle = SuperTimeout.createStopped((n: number) => {}, 100, 5);
const started: boolean = idle.start();
const { createStopped } = SuperInterval;
const idleInterval = createStopped(() => {}, 50);
const idleIntervalIsInterval: Equals<typeof idleInterval, SuperInterval<[]>> = true;
// @ts-expect-error the extra argument does not match the callback
SuperInterval.createStopped((n: number) => {}, 100, "x");

// Read-only state with exact types
const status: SuperTimerStatus = plain.status;
const statusIsExact: Equals<typeof plain.status, "idle" | "running" | "paused" | "cleared" | "completed"> = true;
if (plain.status === "completed") { plain.restart(); }
// @ts-expect-error "complete" is not a status
if (plain.status === "complete") { plain.restart(); }
const delay: number = plain.delay;
const left: number = plain.remainingTime;
const paused: boolean = plain.isPaused;
// @ts-expect-error remainingTime is read-only
plain.remainingTime = 5;
// @ts-expect-error status is read-only
plain.status = "idle";

// pause, resume, and their options
const pausedNow: boolean = plain.pause();
plain.resume();
plain.resume({});
const resumed: boolean = plain.resume({ ignoreGlobalPause: true });
// @ts-expect-error misspelled option
plain.resume({ ignoreGlobalPuase: true });
// @ts-expect-error options must be an object
plain.resume(true);
// @ts-expect-error the option must be a boolean
plain.resume({ ignoreGlobalPause: "yes" });
const restartReturns: Equals<ReturnType<typeof plain.restart>, void> = true;
const clearReturns: Equals<ReturnType<typeof plain.clear>, void> = true;

// getPausedBy() snapshots
const pausedBy = plain.getPausedBy();
const groupNames: readonly (string | null)[] = pausedBy.groups;
const held: boolean = pausedBy.self || pausedBy.global;
// @ts-expect-error unnamed groups are listed as null
const onlyStrings: readonly string[] = pausedBy.groups;
// @ts-expect-error the snapshot is read-only
pausedBy.self = true;
// @ts-expect-error the groups list is read-only
pausedBy.groups.push("lesson");

// SuperTimer covers both kinds, and the two kinds stay distinct
const timers: SuperTimer[] = [plain, withArgs, idle, new SuperInterval(() => {}, 10)];
const anyTimeout: SuperTimeout = withArgs;
// @ts-expect-error a timeout is not an interval
const notInterval: SuperInterval = plain;
function kindOf(timer: SuperTimer): "timeout" | "interval" {
  if (timer instanceof SuperInterval) {
    return "interval";
  }
  const narrowed: Equals<typeof timer, SuperTimeout> = true;
  return "timeout";
}
// @ts-expect-error SuperTimer is a type only, with no runtime global
const isTimer = plain instanceof SuperTimer;

// Subclasses
class Countdown extends SuperTimeout<[number]> {
  constructor(from: number) {
    super((n) => { const count: number = n; }, 1000, from);
  }
}
const countdown = new Countdown(3);

// Groups
const lesson = new SuperTimerGroup("lesson");
const unnamed = new SuperTimerGroup();
new SuperTimerGroup(null);
// @ts-expect-error the name must be a string or null
new SuperTimerGroup(5);
const groupName: string | null = lesson.name;
const groupNameIsExact: Equals<typeof lesson.name, string | null> = true;
// @ts-expect-error name is read-only
lesson.name = "quiz";
// @ts-expect-error size is read-only
lesson.size = 0;
const size: number = lesson.size;
const groupPaused: boolean = lesson.isPaused;

// Pausables
const loop = { pause() {}, resume() {}, restart() {} };
const media = { pause(): void {}, resume(): number { return 1; } };
const callable = Object.assign(() => {}, { pause() {}, resume() {} });

const added: boolean = lesson.add(plain);
lesson.add(new SuperInterval(() => {}, 10));
lesson.add(countdown);
lesson.add(loop);
lesson.add(media);
lesson.add(callable);
// @ts-expect-error groups cannot be nested
lesson.add(unnamed);
// @ts-expect-error a pausable needs resume()
lesson.add({ pause() {} });
// @ts-expect-error pause() and resume() are called with no arguments
lesson.add({ pause(reason: string) {}, resume() {} });
// @ts-expect-error not a timer or a pausable
lesson.add(42);
const has: boolean = lesson.has(plain) || lesson.has(loop);
const removed: boolean = lesson.remove(loop);
const groupPausedNow: boolean = lesson.pause();
const groupResumed: boolean = lesson.resume();
const cleared: number = lesson.clearTimers();
lesson.clearTimers({});
lesson.clearTimers({ unlink: true });
// @ts-expect-error misspelled option
lesson.clearTimers({ unlnk: true });
// @ts-expect-error options must be an object
lesson.clearTimers(true);

// Global pause functions
pauseAllSuperTimers();
resumeAllSuperTimers();
unpauseAllSuperTimers();
const pauseAllReturns: Equals<ReturnType<typeof pauseAllSuperTimers>, void> = true;
const globalPauseReturns: Equals<ReturnType<typeof isSuperTimerGlobalPauseActive>, boolean> = true;
// @ts-expect-error takes no arguments
isSuperTimerGlobalPauseActive(plain);
const count: number = getActiveSuperTimerCount();
const addedGlobally: boolean = subscribeToSuperTimerGlobalPause(loop);
const removedGlobally: boolean = unsubscribeFromSuperTimerGlobalPause(loop);
subscribeToSuperTimerGlobalPause(media);
subscribeToSuperTimerGlobalPause(callable);
// @ts-expect-error timers already follow the global pause
subscribeToSuperTimerGlobalPause(plain);
// @ts-expect-error subclasses are timers too
subscribeToSuperTimerGlobalPause(countdown);
// @ts-expect-error a group's pause must not be released by pause-all
subscribeToSuperTimerGlobalPause(lesson);
// @ts-expect-error unsubscribeFromSuperTimerGlobalPause() also throws on timers
unsubscribeFromSuperTimerGlobalPause(plain);
// @ts-expect-error unsubscribeFromSuperTimerGlobalPause() also throws on groups
unsubscribeFromSuperTimerGlobalPause(lesson);
// @ts-expect-error not a pausable
subscribeToSuperTimerGlobalPause({});
const timerOrLoop = null as unknown as SuperTimeout | typeof loop;
const someTimer = null as unknown as SuperTimer;
const timerOrPausable = null as unknown as SuperTimer | SuperPausable;
const groupOrPausable = null as unknown as SuperTimerGroup | SuperPausable;
const somePausable = null as unknown as SuperPausable;
// @ts-expect-error might be a timer, even though a timer has the same methods as loop
subscribeToSuperTimerGlobalPause(timerOrLoop);
// @ts-expect-error might be a timer
unsubscribeFromSuperTimerGlobalPause(timerOrLoop);
// @ts-expect-error is a timer
subscribeToSuperTimerGlobalPause(someTimer);
// @ts-expect-error might be a timer
subscribeToSuperTimerGlobalPause(timerOrPausable);
// @ts-expect-error might be a group
subscribeToSuperTimerGlobalPause(groupOrPausable);
// @ts-expect-error might be a group
lesson.add(groupOrPausable);
lesson.add(timerOrPausable);
lesson.add(timerOrLoop);
lesson.add(someTimer);
lesson.add(somePausable);
subscribeToSuperTimerGlobalPause(somePausable);
unsubscribeFromSuperTimerGlobalPause(somePausable);
const untyped: any = null;
subscribeToSuperTimerGlobalPause(untyped);
unsubscribeFromSuperTimerGlobalPause(untyped);
lesson.add(untyped);
const unknownValue: unknown = null;
// The names in 2.0 are aliases with the same checks
const addedByAlias: boolean = addSuperPausable(loop);
const removedByAlias: boolean = removeSuperPausable(loop);
// @ts-expect-error timers already follow the global pause
addSuperPausable(plain);
// @ts-expect-error a group's pause must not be released by pause-all
removeSuperPausable(lesson);
// @ts-expect-error unknown must be narrowed first
subscribeToSuperTimerGlobalPause(unknownValue);
// @ts-expect-error unknown must be narrowed first
lesson.add(unknownValue);

// The functions are properties of globalThis. The classes, being class declarations, are not
// typed there, although the script assigns them to globalThis at runtime.
globalThis.pauseAllSuperTimers();
// @ts-expect-error class declarations are not properties of typeof globalThis
globalThis.SuperTimeout;
if (typeof SuperTimeout === "function") { plain.clear(); }

// A module, so the names above stay local and cannot clash with lib.dom globals such as status.
export {};
