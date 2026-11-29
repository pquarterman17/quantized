// Curve Fit's "Fit range" section: the shared range section
// (analysisselection/AnalysisRangeSection) for the "curvefit" tool, plus what is
// Curve Fit's own: the saved fit's range coming back on reopen, and the toggle that
// draws the fitted curve across all the data. Every fit mode reads the range from
// the same selection item.

import type { ReactNode } from "react";

import type { CalcResult, Dataset } from "../../../lib/types";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { useExtendCurve, useExtendFitCurve } from "./useExtendFitCurve";
import { useRestoreFitRange } from "./useRestoreFitRange";

const note = { display: "flex", alignItems: "center", gap: 6, marginTop: 4, color: "var(--text-faint)", fontSize: "var(--font-size-sm)" } as const;

export default function FitRangeSection({ active, modelName, result = null, xOnly = false, extras }: {
  active: Dataset | null;
  /** The fit showing, for the curve toggle. */
  result?: CalcResult | null;
  /** The library model fitted, so the curve toggle can extend its curve (own-equation and Global fits extend their own). */
  modelName?: string;
  /** Global fit: the shared range is X values only (a row range is a per-series override). */
  xOnly?: boolean;
  /** Mode-specific controls (the Global fit's per-dataset overrides). */
  extras?: ReactNode;
}) {
  const extend = useExtendCurve();
  useExtendFitCurve(active, modelName ? { model: modelName } : null, result?.params as number[] | undefined);
  useRestoreFitRange(active);
  return (
    <AnalysisRangeSection toolId="curvefit" active={active} noun="Fit range" xOnly={xOnly} extras={extras} testId="cf-fit-range"
      footer={(
        <label style={note} title="Draw the fitted curve over all the data, not only the fitted range">
          <input type="checkbox" checked={extend.on} onChange={(e) => extend.set(e.target.checked)} />
          Extend the curve across all the data
        </label>
      )} />
  );
}
