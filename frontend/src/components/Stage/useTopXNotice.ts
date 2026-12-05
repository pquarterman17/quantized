// The status-line note for curves flagged `topX` that the live plot leaves out (lib/topXCurves.ts): never silent.
import { useEffect } from "react";

import { useApp } from "../../store/useApp";

export function useTopXNotice(leftOut: readonly number[]): void {
  const n = leftOut.length;
  const setStatus = useApp((s) => s.setStatus);
  useEffect(() => {
    if (!n) return;
    let live = true;
    void import("../../lib/topXReasons")
      .then((m) => live && setStatus(m.topXLeftOutNote(n, m.topXRefusal(useApp.getState()))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [n, setStatus]);
}
