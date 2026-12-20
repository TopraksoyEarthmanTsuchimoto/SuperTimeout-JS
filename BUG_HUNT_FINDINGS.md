# Bug Hunt Findings

Read-only review recorded on 2026-12-20. These are potential future mishaps identified by static inspection; they have not been independently reproduced by running tests.

## Findings

### High — Loading the script twice splits timer control across private registries

Each script load creates a separate `activeTimers` set, then assigns its own constructors and control functions to `globalThis`. If a timer is created using the first copy and the file is loaded again, the latest `pauseAllSuperTimers()` and `getActiveSuperTimerCount()` functions use the second copy's registry. The first timer continues running but cannot be controlled or counted by those global functions. This can happen when a page includes the library through two paths, such as a direct script tag and a bundled dependency.

Relevant code: `supertimeout.js`, registry initialization and global assignments.

### Medium — The timeout demo can report a delayed timer as already completed

The demo's Clear handler treats `remainingTime === 0` as proof that the callback completed. The getter clamps the value to zero as soon as the delay has elapsed, even if browser throttling or a busy event loop has delayed the callback. In that situation, clicking Clear can report “already complete” while leaving the callback scheduled to run.

Relevant code: `supertimeout_example.html`, `myClearFunction()`; `supertimeout.js`, `remainingTime` getter.

### Medium — Slow interval callbacks can make `remainingTime` disagree with the next scheduled tick

After each interval callback, the library resets its elapsed-time baseline to the callback's completion time. The native interval continues on its own schedule. If a callback takes as long as, or longer than, the interval delay, the next tick may be due soon after the callback returns while `remainingTime` reports nearly a full period. Pausing and resuming at that point can delay the next tick further.

Relevant code: `supertimeout.js`, `kOnTickFinally()` and the steady `setInterval()` callback.

### Low — README describes `remainingTime` as a paused-time snapshot

The README says `remainingTime` is the value “at the moment of pausing,” but the implementation returns a live countdown while running. Consumers following the README may misunderstand the property's behavior.

Relevant code: `README.md`, Properties section; `supertimeout.js`, `remainingTime` getter.

### Release risk — CDN URL tracks the moving `main` branch

The README's CDN example points at `@main`. Consumers can receive source changes without changing their URL, making deployed behavior hard to pin or reproduce. The existing TODO already calls for pinning a release version.

Relevant code: `README.md`, Installation section; `TODO.md`, CDN / install story.

### Known open risk — Wall-clock adjustments can distort elapsed-time calculations

The implementation uses `Date.now()` for elapsed-time math. If the system clock moves forward or backward, the calculated remaining time can be distorted. The TODO already records evaluating `performance.now()` and documenting background-tab behavior.

Relevant code: `supertimeout.js`, `remainingTime`, `kStart()`, and `resume()`; `TODO.md`, Clock source.

## Review scope

This record came from static inspection. No files other than this findings record were changed, and the test suite was not run.
