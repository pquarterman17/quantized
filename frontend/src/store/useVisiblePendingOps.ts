// The pending operations old enough to show (the status bar's busy indicator, and the empty stage's import notice).

import { useEffect, useState } from "react";

import { usePendingOps, type PendingOp } from "./pendingOps";

// P3.4 slice 2 (2026-07-26 audit gap #2): an op younger than this is likely
// to finish before a user could even register seeing it — showing it
// immediately would make every fast command flicker a busy dot. 250 ms
// matches the plan's own age-gate.
const PENDING_OP_MIN_AGE_MS = 250;

// How often to re-check ages while at least one op is still under the gate —
// only needs to be finer than the gate itself, not per-frame.
const PENDING_OP_POLL_MS = 100;

/** `usePendingOps().ops` filtered to ones old enough to show. beginOp/endOp
 *  already trigger a re-render at start/end; the interval here only covers
 *  the silent stretch in between, where an op crosses the age threshold
 *  without any store change of its own — it runs only while ops exist. */
export function useVisiblePendingOps(): PendingOp[] {
  const ops = usePendingOps((s) => s.ops);
  const [, tick] = useState(0);
  useEffect(() => {
    if (ops.length === 0) return;
    const t = setInterval(() => tick((n) => n + 1), PENDING_OP_POLL_MS);
    return () => clearInterval(t);
  }, [ops]);
  return ops.filter((o) => Date.now() - o.startedAt >= PENDING_OP_MIN_AGE_MS);
}
