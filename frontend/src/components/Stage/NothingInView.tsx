// The card for a view with no point in it (RangeHiddenNotice, PanelRangeNotice): what happened, and the two ways out.
// "Back" is the previous view, offered only for the live plot when there is one to go back to.

import { useApp } from "../../store/useApp";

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
  const canGoBack = useApp((s) => live && s.viewHistory.length > 0);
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
          {canGoBack && <button type="button" className="qz-btn" onClick={backView}>Back</button>}
          {onShowAll && <button type="button" className="qz-btn" onClick={onShowAll}>Show all data</button>}
        </div>
      )}
    </div>
  );
}
