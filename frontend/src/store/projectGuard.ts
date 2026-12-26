// The project guard for async actions that write to the store after an await
// (audit 2026-12-26, area 4). It is the store's own guard, `docEpoch`
// (store/workspaceHydration.ts: every Open / New / restore gives the document
// a new one), read the way store/reimportSettle.ts and store/workspaceIO.ts
// read it; this module only gives it one shape so every action says the same
// thing the same way.
//
// THE RULE: take a guard before the first await. Before each write that
// follows an await, ask `moved()`. When it says yes the action stops writing,
// cleans up nothing in the project now open (it made nothing there), and
// tells the user once, in plain words, what was not applied (`tell`). What it
// had already written into the project it started in is that project's
// business: the user saved or discarded it by their own choice.
//
// Only lazy code imports this (workshop hooks, drop handlers), so it costs the
// startup bundle nothing.

import { toast } from "./toasts";
import { useApp } from "./useApp";

export interface ProjectGuard {
  /** Another project is open than the one the action started in. */
  moved: () => boolean;
  /** Say once what was not applied; later calls say nothing. */
  tell: (message: string) => void;
  /** A signal that also aborts the moment the project is replaced, so work
   *  that already honours cancellation stops at its next check. `outer`: the
   *  user's own Cancel. Call `release` when the action ends. */
  signal: (outer?: AbortSignal) => AbortSignal;
  release: () => void;
}

export function projectGuard(): ProjectGuard {
  const epoch = useApp.getState().docEpoch;
  const moved = (): boolean => useApp.getState().docEpoch !== epoch;
  let told = false;
  const stops: (() => void)[] = [];
  return {
    moved,
    tell(message) {
      if (told) return;
      told = true;
      toast(message, "danger");
    },
    signal(outer) {
      const own = new AbortController();
      const stop = (): void => own.abort();
      if (outer?.aborted || moved()) stop();
      outer?.addEventListener("abort", stop, { once: true });
      // The store tells its subscribers inside the write, so the signal is
      // aborted before any continuation of the action can run.
      const off = useApp.subscribe((s) => {
        if (s.docEpoch !== epoch) stop();
      });
      stops.push(off, () => outer?.removeEventListener("abort", stop));
      return own.signal;
    },
    release() {
      for (const off of stops.splice(0)) off();
    },
  };
}
