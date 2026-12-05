// What the live plot does with curves flagged `topX` (lib/topXCurves.ts `topXPlan`). The store selector returns a STRING so the snapshot is stable.
import { useMemo } from "react";

import { topXPlan, type TopXPlan } from "../../lib/topXCurves";
import { useApp } from "../../store/useApp";

export function useTopPlan(): TopXPlan {
  const key = useApp((s) => JSON.stringify(topXPlan(s)));
  return useMemo(() => JSON.parse(key) as TopXPlan, [key]);
}
