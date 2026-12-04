// The focused plot's curve rows as a RENDER input (store/curveRowsLive.ts has the one-shot read): recomputed only when the plot's own
// inputs change, and again once the resolver's chunk has arrived. Used by the lazy panels only.

import { useEffect, useMemo, useState } from "react";

import type { CurveRowsInput } from "../lib/curveRows";
import { curveRowsOf } from "./curveRowsLive";
import { useApp } from "./useApp";

/** The same, as a render input: recomputed only when the plot's own inputs change. */
export function useCurveRows(): CurveRowsInput {
  const activeId = useApp((s) => s.activeId);
  const seriesStyles = useApp((s) => s.seriesStyles);
  const facetKey = useApp((s) => s.facetKey);
  const groupKey = useApp((s) => s.groupKey);
  const polarMode = useApp((s) => s.polarMode);
  const statMode = useApp((s) => s.statMode);
  const stackMode = useApp((s) => s.stackMode);
  const xFmt = useApp((s) => s.xFmt);
  const [loaded, setLoaded] = useState(false); // the resolver's chunk arrived: answer again (until then a limited curve reads "loading")
  const wants = Object.values(seriesStyles).some((st) => st?.rows);
  useEffect(() => { if (wants && !loaded) void import("../lib/curveRows").then(() => setLoaded(true), () => undefined); }, [wants, loaded]);
  return useMemo(() => curveRowsOf({ activeId, seriesStyles, facetKey, groupKey, polarMode, statMode, stackMode, xFmt }), [activeId, seriesStyles, facetKey, groupKey, polarMode, statMode, stackMode, xFmt, loaded]); // eslint-disable-line react-hooks/exhaustive-deps -- `loaded`: the chunk settling
}
