// The unanswered sessions' pins (lib/autosave.ts's pending-recovery marker): a
// lazy chunk, since only the recovery prompts name or answer one. `pins` is a
// stack, oldest first, so answering the newest leaves the earlier ones kept.

import { autosaveRestorePending, autosaveState, writeMarker } from "./autosave";

/** Sessions protected at once. Past it the second-oldest goes back to the
 *  ordinary rotation: the oldest, waiting longest, and the newest stay. */
export const MAX_PINS = 3;

/** The session captured before `at` is waiting for an answer: raise the pin to
 *  cover it (a bare failure, `autosaveRestorePending`, keeps the pin). */
export function holdSession(error: string, at: number, kept = false): void {
  const { pins } = autosaveState;
  autosaveState.pinBefore = Math.max(at, autosaveState.pinBefore ?? 0);
  if (at > (pins.at(-1) ?? 0)) pins.push(at);
  if (pins.length > MAX_PINS) pins.splice(1, 1);
  autosaveRestorePending(error, at, kept);
}

/** The newest waiting session was recovered or discarded. */
export function autosaveRestoreSettled(): void {
  const { pins } = autosaveState;
  pins.pop();
  autosaveState.pinBefore = pins.at(-1) ?? null;
  autosaveState.restoreError = autosaveState.carried = null;
  autosaveState.restoreKept = false;
  writeMarker(pins);
}
