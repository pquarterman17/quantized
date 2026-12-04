// The affine curves flagged `topX` are drawn at, for the live plot (lib/topXCurves.ts). The store selector returns a STRING so the snapshot is stable.
import { useMemo } from "react";

import { topXAff } from "../../lib/topXCurves";
import { useApp } from "../../store/useApp";

export function useTopAff(): [number, number] | undefined {
  const key = useApp((s) => JSON.stringify(topXAff(s)));
  return useMemo(() => (JSON.parse(key) as [number, number] | null) ?? undefined, [key]);
}
