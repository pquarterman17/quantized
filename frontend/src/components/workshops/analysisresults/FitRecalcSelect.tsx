// The ONE per-fit recalculation control (plan item 61, W56), beside Recalculate: Automatic refits the fit when its data change, When asked
// only marks it out of date (Recalculate refreshes it), Never freezes it. It shows the mode in force: the fit's own, else the project's
// (what an older file's fits follow). One undo step per change (store/fitRecalcSet.ts, lazy).

import { fitRecalcMode } from "../../../lib/fitRecalcMode";
import { runLazy } from "../../../lib/runLazy";
import { useApp } from "../../../store/useApp";

const LABEL = { auto: "Automatic", manual: "When asked", off: "Never" } as const;
const HINT = {
  auto: "refits when its data change",
  manual: "marked out of date when its data change; Recalculate refreshes it",
  off: "frozen: never marked, never refitted",
} as const;

export default function FitRecalcSelect({ datasetId, disabled }: { datasetId: string; disabled?: boolean }) {
  const mode = useApp((s) => fitRecalcMode(s.datasets, datasetId, s.recalcMode));
  const own = useApp((s) => s.datasets.find((d) => d.id === datasetId)?.fitSpec?.recalc);
  return (
    <label className="qz-analysis-caption" title={`${own ? "This fit's own mode" : "Following the project's mode"}: ${HINT[mode]}`}>
      Recalculation{" "}
      <select
        className="qz-select"
        aria-label="Recalculation mode of this fit"
        value={mode}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value as keyof typeof LABEL;
          void runLazy("Loading…", () => import("../../../store/fitRecalcSet")).then((m) => m.setFitRecalc(datasetId, next));
        }}
      >
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((k) => <option key={k} value={k}>{LABEL[k]}</option>)}
      </select>
    </label>
  );
}
