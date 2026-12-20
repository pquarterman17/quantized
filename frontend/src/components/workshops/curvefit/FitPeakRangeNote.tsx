// A fit whose peak is not where the data are (calc/fit_peak_range.py): a plain note under the result. The fit
// converged and its numbers are kept, so this is not the "did not converge" banner. Works for every fit path
// (single, global, compare, Peak analyzer): `results` are the fit objects whose notes to show, each sentence once.

import { peakRangeTexts } from "../../../lib/fitPeakNotes";

export default function FitPeakRangeNote({ result, also = null, skipCentre = false }: {
  result: object | null;
  /** A second fit of the same run (a comparison's other fit): its repeated sentences read once. */
  also?: object | null;
  /** The centre sentence is already in the result's own warnings (the Peak analyzer model fit): show the rest. */
  skipCentre?: boolean;
}) {
  const texts = peakRangeTexts(result, also).filter((t) => !skipCentre || !/ is outside the fitted range/.test(t));
  if (!texts.length) return null;
  return (
    <div className="qzk-ds-meta qzk-msg" role="note" aria-label="Peak outside the fitted range" style={{ marginTop: 10 }}>
      {texts.map((t) => (
        <div key={t} style={{ marginTop: 4 }}>
          {t}
        </div>
      ))}
    </div>
  );
}
