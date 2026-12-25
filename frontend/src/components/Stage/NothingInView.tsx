// The card for a view with no point in it (RangeHiddenNotice, PanelRangeNotice): what happened, and the two ways out.
// "Back" is the previous view, offered only for the live plot when the last recorded view change is
// the one on screen: a typed range or a dataset switch records none, so Back would skip past it.

import { useApp } from "../../store/useApp";
import { ownStep } from "../../store/viewHistory";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  /** A muted second line: the range that holds the view, or why it cannot be cleared here. */
  detail: string;
  /** Clears the fixed ranges; absent when this view cannot (a page grid's own panel ranges). */
  onShowAll?: () => void;
  /** False for a background window: view history belongs to the live plot. */
  live?: boolean;
}

export default function NothingInView({ detail, onShowAll, live = true }: Props) {
  const backView = useApp((s) => s.backView);
  const canGoBack = useApp((s) => {
    const after = live ? ownStep(s)?.after : undefined;
    return after !== undefined && String(after.xLim) === String(s.xLim) && String(after.yLim) === String(s.yLim)
      && (after.y2Lim === undefined || String(after.y2Lim) === String(s.y2Lim));
  });
  return (
    <div
      role="status"
      data-range-hidden-notice=""
      className="qzk-glass"
      style={{ position: "absolute", top: "45%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5, maxWidth: "80%", display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--space-3, 8px)", padding: "var(--space-4, 12px) var(--space-5, 16px)", textAlign: "center" }}
    >
      <strong>Nothing to show in this view.</strong>
      <span className="qzk-helptext">{detail}</span>
      {(canGoBack || onShowAll) && (
        <div style={{ display: "flex", gap: "var(--space-3, 8px)" }}>
          {canGoBack && <Button type="button" onClick={backView}>Back</Button>}
          {onShowAll && <Button type="button" onClick={onShowAll}>Show all data</Button>}
        </div>
      )}
    </div>
  );
}
