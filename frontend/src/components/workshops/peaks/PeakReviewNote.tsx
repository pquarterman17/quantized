// Peaks workshop - the fit-quality line above the fitted table: how many peaks
// need review, and the detected peaks whose fit was rejected (kept, with why).

import { fmtNum } from "../../../lib/format";
import type { PeakFlag, PeakReview } from "../../../lib/peakFitReview";

const warn = { color: "var(--warn, var(--text-faint))", whiteSpace: "normal" } as const;

/** The flag cell for one fitted row: a short label, the sentences in the tooltip. */
export function ReviewCell({ flags }: { flags: readonly PeakFlag[] | undefined }) {
  if (!flags || flags.length === 0) return null;
  const kinds = [...new Set(flags.map((f) => f.kind))].join(", ");
  return <span title={flags.map((f) => f.text).join("; ")} style={{ color: "var(--warn, inherit)" }}>{"\u26A0 "}{kinds}</span>;
}

export default function PeakReviewNote({ review }: { review: PeakReview }) {
  if (review.needReview === 0) return null;
  const n = review.needReview;
  return (
    <div className="qzk-ds-meta" role="status" data-peak-review style={{ ...warn, marginBottom: 4 }}>
      {`${n} peak${n === 1 ? " needs" : "s need"} review`}
      {review.skipped.map((k) => (
        <div key={k.index}>
          {`Not fitted: detected peak at ${fmtNum(k.center)} - ${k.reason}.`}
        </div>
      ))}
    </div>
  );
}
