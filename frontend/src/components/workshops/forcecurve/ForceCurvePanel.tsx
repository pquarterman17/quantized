// Force curve (AFM): from the deflection and Z of one file to a force-distance
// figure and a table of numbers. Pick the columns, check the calibration, and
// every step (segments, baseline, contact point, separation, adhesion) is shown
// and can be overridden. Logic lives in useForceCurve; the calc is calc/force_*.

import { useEffect, useMemo, useState } from "react";

import ToolWindow from "../../overlays/ToolWindow";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import StatsBatchSection from "../analysisselection/StatsBatchSection";
import { useLoadColumns } from "../analysisextras/columnPicks";
import { useActiveDataset } from "../../../store/useApp";
import ForceInputs from "./ForceInputs";
import ForcePairs from "./ForcePairs";
import ForceResults from "./ForceResults";
import ForceSteps from "./ForceSteps";
import { batchBlocked, runForceItem } from "./forceBatch";
import { FORCE_SUMMARY_HEADERS } from "./forceTable";
import { retractZ } from "./forceGuess";
import { useForceCurve } from "./useForceCurve";

export default function ForceCurvePanel() {
  const hide = useAnalysisExtras((s) => s.hide);
  const g = useForceCurve();
  const active = useActiveDataset();
  const load = useLoadColumns(false);
  const [curve, setCurve] = useState<{ z: number[]; y: number[]; yr: number[] | null; zr: number[] | null } | null>(null);
  const { z, defl, retract } = g.picks;
  const zr = retractZ(active?.data.metadata, g.columns, z, defl, retract);
  // The same finite columns the analysis read, kept for the figure export.
  useEffect(() => {
    if (!active || !g.result) return;
    let live = true;
    load(active.id, [z, defl, ...(retract === null ? [] : [retract]), ...(zr === null ? [] : [zr])]).then((got) => {
      if (live) setCurve({ z: got.columns[0]!, y: got.columns[1]!, yr: retract === null ? null : got.columns[2]!, zr: zr === null ? null : got.columns[3]! });
    }, () => undefined);
    return () => { live = false; };
  }, [active, g.result, z, defl, retract, zr, load]);
  const blocked = useMemo(() => batchBlocked(g.s), [g.s]);
  return (
    <ToolWindow id="force-curve" title="Force curve" width={520} onClose={() => hide("force-curve")}>
      {!g.hasData ? (
        <div className="qzk-helptext">Select a worksheet with a Z column and a deflection column from an AFM force curve.</div>
      ) : (
        <>
          <ForceInputs g={g} />
          <ForcePairs g={g} loadPairs={async (cols) => {
            if (!active) throw new Error("No worksheet.");
            const got = await load(active.id, [z, ...cols]);
            return { z: got.columns[0]!, cols: new Map(cols.map((c, i) => [c, got.columns[i + 1]!])) };
          }} />
          <ForceSteps g={g} />
          {g.busy && <div className="qzk-ds-meta" style={{ marginTop: 8 }}>Analysing…</div>}
          {g.error && <div className="qzk-ds-meta" role="alert" style={{ marginTop: 10, color: "var(--warn)" }}>{g.error}</div>}
          <ForceResults g={g} curve={curve} />
          <StatsBatchSection
            toolId="force-curve"
            label="Force curve"
            meaning="Each selected worksheet is one force curve: its Z and deflection columns are read by the names picked above."
            summaryColumns={FORCE_SUMMARY_HEADERS}
            blockedReason={blocked}
            resultParameters={{ settings: JSON.stringify(g.s), z: g.names.z, defl: g.names.defl, retract: g.names.retract ?? "" }}
            runItem={(dataset) => runForceItem(dataset, { ...g.names, stated: g.stated }, g.s)}
          />
        </>
      )}
    </ToolWindow>
  );
}
