// The lock on a Save As destination, taken before anything is written there.
// Moved out of store/workspaceIO.ts (the 500-line ceiling).

import { classifyLock, type LockRecord, type LockStatus } from "../lib/lockState";
import { statusFromRefusal, type LockProvider } from "./projectLock";

/** I2 (P0-3/P1-1): acquire the lock for a Save-As DESTINATION before ever
 *  writing to it — a single read+classify+CAS-acquire sequence against the
 *  LIVE `useProjectLock` provider, but deliberately WITHOUT touching the
 *  store's live `path`/`status`/`record` until the write itself has
 *  actually succeeded (`runSaveWorkspaceToFile` below does that transfer).
 *  Pointing `useProjectLock.path` at the new destination before a write
 *  that might still fail would desync it from `useApp.currentProject` —
 *  the exact P3 bug `lib/openWorkspaceReplace.ts`'s `reserveLockForSwitch`
 *  exists to avoid, applied here to the Save-As path too.
 *
 *  A LIVE other holder refuses outright. A STALE one is taken over
 *  DIRECTLY, with no "Take Over Editing" UI gate — Save As has always been
 *  allowed to proceed over a merely-stale destination (the pre-existing P2
 *  ruling this preserves: a fresh, deliberately-dialog-picked destination
 *  is not the silent background write L0.47's explicit-takeover gate
 *  exists to prevent). */
export async function acquireDestinationLock(
  provider: LockProvider,
  instanceId: string,
  destination: string,
): Promise<{ ok: true; record: LockRecord } | { ok: false; status: LockStatus; cannotCreate?: boolean; unverifiable?: boolean }> {
  const now = Date.now();
  let current: LockRecord | null;
  try {
    current = await provider.read(destination);
  } catch {
    return { ok: false, status: "held-by-other-live", unverifiable: true };
  }
  const status = classifyLock(current, instanceId, now);
  if (status === "held-by-other-live") return { ok: false, status };
  // The lock on disk is this window's own, and the store lost track of it (a
  // drive that was away for a while, a folder renamed and renamed back): use
  // it as it is. The backend refuses to take a live lock twice, and that
  // refusal read as "locked by another instance". The write checks the token.
  if (status === "held-by-me" && current?.token) return { ok: true, record: current };
  try {
    const result =
      status === "held-by-other-stale"
        ? await provider.takeOver(destination, current?.token ?? "")
        : await provider.tryAcquire(destination);
    if (!result.acquired || result.record === null) {
      // R4/F4: reuse `store/projectLock.ts`'s own `statusFromRefusal`
      // rather than re-deriving this inline — a CAS refusal whose provider
      // could not verify anything (no bridge / a thrown call / a malformed
      // response / a `contended` OS-lock busy signal) still reports
      // `record: null`, and `classifyLock(null, ...)` alone would
      // misreport that as `"unlocked"`. An inline re-derivation had
      // drifted to check only `unverifiable` and silently ignore
      // `contended` (F4, code review follow-up); a single shared function
      // is what keeps every CAS-refusal call site honest going forward.
      return { ok: false, status: statusFromRefusal(result, instanceId, Date.now()), cannotCreate: result.cannotCreate === true, unverifiable: result.unverifiable };
    }
    return { ok: true, record: result.record };
  } catch {
    return { ok: false, status: "held-by-other-live", unverifiable: true };
  }
}
