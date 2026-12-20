// A fit whose peak is not where the data are (calc/fit_peak_range.py): a plain note under the result. The fit
// converged and its numbers are kept, so this is not the "did not converge" banner.

import { peakRangeNotes } from "../../../lib/fitPeakNotes";
import type { CalcResult } from "../../../lib/types";

export default function FitPeakRangeNote({ result }: { result: CalcResult | null }) {
  const notes = peakRangeNotes(result);
  if (!notes.length) return null;
  return (
    <div className="qzk-ds-meta qzk-msg" role="note" aria-label="Peak outside the fitted range" style={{ marginTop: 10 }}>
      {notes.map((n) => (
        <div key={n.code + (n.peak ?? "")} style={{ marginTop: 4 }}>
          {n.text}
        </div>
      ))}
    </div>
  );
}
