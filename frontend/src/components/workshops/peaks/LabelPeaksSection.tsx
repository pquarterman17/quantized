// The "Label all N fitted peaks…" button of the Peaks panel. A fitted peak that shrank to nothing is not counted: "Label
// all" leaves it out too (usePeakLabels).

import { withHeight } from "../../../lib/peakFitReview";
import { Button } from "../../primitives";

interface Props {
  peaks: readonly { height: number }[];
  kind: "fitted" | "detected";
  /** How many rows of the table are selected; 0 labels them all. */
  selected: number;
  labeling: boolean;
  outOfDate: boolean;
  onLabel: () => void;
}

export default function LabelPeaksSection({ peaks, kind, selected, labeling, outOfDate, onLabel }: Props) {
  const count = selected > 0 ? selected : withHeight(peaks).length;
  const which = selected > 0 ? `Label ${count} selected` : `Label all ${count}`;
  return (
    <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 8 }}>
      <div className="qzk-ds-meta" style={{ color: "var(--text-faint)", marginBottom: 4 }}>
        Turns {kind} peaks into ordinary, editable annotations.
      </div>
      <Button size="sm" disabled={labeling || outOfDate} title={outOfDate ? "Fit again: the find settings changed after this fit." : undefined} onClick={onLabel}>
        {labeling ? "Labeling…" : `${which} ${kind} peak${count === 1 ? "" : "s"}…`}
      </Button>
    </div>
  );
}
