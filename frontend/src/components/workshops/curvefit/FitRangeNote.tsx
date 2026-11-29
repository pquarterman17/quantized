// The Results tab's one-line reminder of the range the fit was run over (the Fit range section itself sits in
// the Setup tab, or below the equation's parameter table). Nothing when the whole data is fitted.

import { fitRangeText } from "../../../lib/analysisRangeRule";
import { useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";

export default function FitRangeNote() {
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit")?.items[0] ?? null);
  const text = fitRangeText(item);
  return text ? <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }} data-testid="cf-fit-range-note">Fit range: {text}</div> : null;
}
