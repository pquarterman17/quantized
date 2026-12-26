// Peaks workshop - the fit-quality line above the fitted table: how many peaks
// need review, and the detected peaks whose fit was rejected (kept, with why).

import type { MouseEvent } from "react";

import { fmtNum } from "../../../lib/format";
import type { PeakFlag, PeakReview } from "../../../lib/peakFitReview";
import Icon from "../../../lib/Icon";
import { WARNING } from "../../../lib/glyphPaths";

/** Up to this many flagged rows are named in the summary line. */
const MAX_NAMED = 6;
const warn = { color: "var(--warn, var(--text-faint))", whiteSpace: "normal" } as const;

/** Header of the narrow flag column (right after "#"). */
export const REVIEW_HEADER = <span role="img" aria-label="needs review"><Icon d={WARNING} /></span>;

const nowrap = { whiteSpace: "nowrap", color: "var(--warn, inherit)" } as const;

/** The flag cell for one fitted row: a warning sign and a short code on ONE
 *  line (a flagged row is never taller than its neighbours); the whole reason
 *  is one sentence in the tooltip. */
export function ReviewCell({ flags }: { flags: readonly PeakFlag[] | undefined }) {
  if (!flags || flags.length === 0) return null;
  const kinds = [...new Set(flags.map((f) => f.kind))];
  const sentence = `${flags.map((f) => f.text).join(", and ")}.`;
  const code = kinds.length === 1 ? kinds[0] : `${kinds[0]}+${kinds.length - 1}`;
  return (
    <span title={sentence} aria-label={`needs review: ${kinds.join(", ")}`} style={nowrap}>
      <Icon d={WARNING} />{" "}{code}
    </span>
  );
}

export default function PeakReviewNote({ review }: { review: PeakReview }) {
  if (review.needReview === 0) return null;
  const n = review.needReview;
  const rows = review.rows.flatMap((f, i) => (f.length > 0 ? [i + 1] : []));
  const text = rows.length > 0 && rows.length <= MAX_NAMED && review.skipped.length === 0
    ? `Peak${rows.length === 1 ? "" : "s"} ${rows.join(", ")} ${rows.length === 1 ? "needs" : "need"} review`
    : `${n} peak${n === 1 ? " needs" : "s need"} review`;
  // Clicking brings the first flagged row into view (the note and the table share a parent).
  const jump = (e: MouseEvent<HTMLElement>) =>
    e.currentTarget.parentElement?.querySelector('tr[data-review="true"]')?.scrollIntoView?.({ block: "center" });
  return (
    <div className="qzk-ds-meta" role="status" data-peak-review style={{ ...warn, marginBottom: 4 }}>
      <span onClick={jump} style={{ cursor: rows.length > 0 ? "pointer" : undefined }}>{text}</span>
      {review.skipped.map((k) => (
        <div key={k.index}>
          {`Not fitted: detected peak at ${fmtNum(k.center)} - ${k.reason}.`}
        </div>
      ))}
    </div>
  );
}
