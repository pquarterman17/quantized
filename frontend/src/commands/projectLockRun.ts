// The Take Over Editing / Open as Copy bodies, moved verbatim out of
// commands/projectLockCommands.ts so they load on first use instead of at
// startup (bundle diet slice 17, plans/BUNDLE_HEADROOM.md). See that module's
// header for why both refuse with a toast instead of being disabled, and why
// Open as Copy refuses the browser autosave slot first.

import { useProjectLock } from "../store/projectLock";
import { BROWSER_AUTOSAVE_LOCK_PATH } from "../store/projectLockPaths";
import { toast } from "../store/toasts";

export function takeOverEditing(): void {
  const lock = useProjectLock.getState();
  if (lock.status !== "held-by-other-stale") {
    toast(
      lock.status === "held-by-other-live" && (lock.record === null || lock.record.instanceId === lock.instanceId)
        ? "Take over editing is not available: the lock could not be read."
        : lock.status === "held-by-other-live"
        ? "Take over editing is not available: the other instance is still responding."
        : "Nothing to take over: this project is not locked by another instance.",
      "info",
    );
    return;
  }
  void lock.takeOverEditing().then((ok) => {
    // Closed or switched projects meanwhile: the takeover was dropped, nothing to report.
    if (!ok && useProjectLock.getState().path !== lock.path) return;
    toast(ok ? "Took over editing." : "Take over failed: the other instance is responding again.", ok ? "ok" : "danger");
  });
}

export function openAsCopy(): void {
  const lock = useProjectLock.getState();
  // Ordering (review round 4): the generic "not read-only" refusal
  // runs FIRST — a session that already holds (or is mid-engaging)
  // the autosave lock gets the accurate "nothing to copy" message,
  // never advice to "take over editing" it already has. The
  // browser-slot refusal below only applies where a copy would
  // otherwise be OFFERED (a genuinely read-only session).
  if (lock.status !== "held-by-other-live" && lock.status !== "held-by-other-stale") {
    toast("Nothing to copy: this project is not currently read-only.", "info");
    return;
  }
  if (lock.path === BROWSER_AUTOSAVE_LOCK_PATH) {
    toast("This browser has a single autosave slot. Take over editing instead.", "info");
    return;
  }
  lock.openAsCopy();
  toast("Opened as a copy. Save will prompt for a new location.", "ok");
}
