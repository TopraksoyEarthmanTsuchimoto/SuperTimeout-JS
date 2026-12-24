// Compile-time checks for supertimeout-extras.d.ts on a page. Nothing here runs; the TypeScript compiler
// only checks it. Each @ts-expect-error line must fail to compile; every other line must compile.
// Run these four commands, then the same four with typescript@4.9 in place of typescript (the current
// release). npx downloads TypeScript into npm's cache, nothing into the repository.
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020,dom types/check-extras.ts
//   npx -y -p typescript tsc --noEmit --strict --exactOptionalPropertyTypes --target es2020 --lib es2020,dom types/check-extras.ts
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020,webworker supertimeout-extras.d.ts
//   npx -y -p typescript tsc --noEmit --strict --target es2020 --lib es2020 supertimeout-extras.d.ts
// The last two check that the declaration file also works in a Web Worker project and without browser names.

/// <reference path="../supertimeout-extras.d.ts" />

type Equals<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;

const { AllMediaAndAnimationsPausable, MediaPausable, AudioContextPausable, FrameLoop } = SuperTimeoutExtras;
const group = new SuperTimerGroup("game");

// The page scan
const scan = new AllMediaAndAnimationsPausable();
const scanPaused: boolean = scan.pause();
const scanResumed: boolean = scan.resume();
subscribeToSuperTimerGlobalPause(scan);
unsubscribeFromSuperTimerGlobalPause(scan);
addSuperPausable(scan);
group.add(scan);
new AllMediaAndAnimationsPausable({});
new AllMediaAndAnimationsPausable({
  onResumeRefused({ item, kind, error }) {
    const exactKind: Equals<typeof kind, "media" | "animation"> = true;
    const exactError: Equals<typeof error, unknown> = true;
  },
});
new AllMediaAndAnimationsPausable({
  onResumeRefused(refusal) {
    if (refusal.kind === "media") {
      refusal.item.play();
      const media: HTMLMediaElement = refusal.item;
    } else {
      const animation: Animation | SVGSVGElement = refusal.item;
      // @ts-expect-error it is not a media element
      const media: HTMLMediaElement = refusal.item;
    }
  },
});
new AllMediaAndAnimationsPausable({ onResumeRefused: async () => {} });
// @ts-expect-error misspelled option
new AllMediaAndAnimationsPausable({ onResumeRefuse() {} });
// @ts-expect-error the callback must be in an options object
new AllMediaAndAnimationsPausable(() => {});
// @ts-expect-error the callback must be a function
new AllMediaAndAnimationsPausable({ onResumeRefused: true });

// One media element
const music = new Audio("music.mp3");
const video = document.createElement("video");
subscribeToSuperTimerGlobalPause(new MediaPausable(music));
group.add(new MediaPausable(video, {
  onResumeRefused({ item, kind }) {
    const exactItem: Equals<typeof item, HTMLVideoElement> = true;
    const exactKind: Equals<typeof kind, "media"> = true;
  },
}));
const anyMedia: SuperTimeoutExtras.MediaPausable = new MediaPausable(video);
// @ts-expect-error the element may be missing
new MediaPausable(document.querySelector("audio"));
// @ts-expect-error an element, not a selector
new MediaPausable("audio");
// @ts-expect-error not a media element
new MediaPausable(document.body);
// @ts-expect-error an animation is not a media element
new MediaPausable(document.body.animate([], 100));
// @ts-expect-error misspelled option
new MediaPausable(music, { onresumerefused() {} });

// One AudioContext
const audio = new AudioContext();
subscribeToSuperTimerGlobalPause(new AudioContextPausable(audio));
new AudioContextPausable(audio, {
  onResumeRefused({ item, kind }) {
    const exactItem: Equals<typeof item, AudioContext> = true;
    const exactKind: Equals<typeof kind, "audio-context"> = true;
    item.resume();
  },
});
// @ts-expect-error an offline context cannot be paused like this
new AudioContextPausable(new OfflineAudioContext(1, 1, 44100));
// @ts-expect-error not an AudioContext
new AudioContextPausable(music);

// The frame loop
const loop = new FrameLoop(function (frame) {
  const self: SuperTimeoutExtras.FrameLoop = this;
  const delta: number = frame.delta;
  const runTime: number = frame.runTime;
  // @ts-expect-error frames are read-only
  frame.delta = 0;
  // @ts-expect-error there is no frame.time
  frame.time;
  this.pause();
});
new FrameLoop(() => {}, {});
new FrameLoop((frame) => frame.delta, { maxDelta: 50 });
new FrameLoop(() => {}, { maxDelta: Infinity });
const idle: SuperTimeoutExtras.FrameLoop = FrameLoop.createStopped((frame) => {}, { maxDelta: 50 });
const started: boolean = idle.start();
const paused: boolean = loop.pause();
const resumed: boolean = loop.resume({ ignoreGlobalPause: true });
const loopStatus: SuperTimerStatus = loop.status;
const isPaused: boolean = loop.isPaused;
const pausedBy: SuperTimerPausedBy = loop.getPausedBy();
loop.restart();
loop.clear();
// @ts-expect-error the callback must be a function
new FrameLoop();
// @ts-expect-error the callback gets only the frame
new FrameLoop((frame, extra) => {});
// @ts-expect-error the number must be in an options object
new FrameLoop(() => {}, 50);
// @ts-expect-error misspelled option
new FrameLoop(() => {}, { maxdelta: 50 });
// @ts-expect-error maxDelta is a number
new FrameLoop(() => {}, { maxDelta: "50" });
// @ts-expect-error misspelled option
loop.resume({ ignoreGlobalPuase: true });
// @ts-expect-error a loop has no delay
loop.delay;
// @ts-expect-error a loop has no remainingTime
loop.remainingTime;
// @ts-expect-error status is read-only
loop.status = "idle";

// A loop joins groups as a timer, and follows the global pause by itself
group.add(loop);
const inGroup: boolean = group.has(loop);
group.remove(loop);
class GameLoop extends FrameLoop {
  score = 0;
}
const game = new GameLoop(() => {});
group.add(game);
// @ts-expect-error a loop already follows the global pause
subscribeToSuperTimerGlobalPause(loop);
// @ts-expect-error subclasses are loops too
subscribeToSuperTimerGlobalPause(game);
// @ts-expect-error a loop already follows the global pause
unsubscribeFromSuperTimerGlobalPause(loop);
// @ts-expect-error the old name checks the same
addSuperPausable(loop);
const loopOrScan = null as unknown as SuperTimeoutExtras.FrameLoop | typeof scan;
// @ts-expect-error might be a loop
subscribeToSuperTimerGlobalPause(loopOrScan);
// @ts-expect-error a loop is not a timeout
const timeout: SuperTimeout = loop;

// The core's own types stay as they were: SuperTimer is a timer with a delay
const timer = null as unknown as SuperTimer;
const timerDelay: number = timer.delay;
const timerIsExact: Equals<SuperTimer, SuperTimeout | SuperInterval> = true;
// @ts-expect-error timers already follow the global pause
subscribeToSuperTimerGlobalPause(timer);

// @ts-expect-error the namespace has no such member
SuperTimeoutExtras.FrameLop;
