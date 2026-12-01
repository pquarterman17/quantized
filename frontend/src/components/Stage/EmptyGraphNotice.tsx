// The stage's centred reason for a live graph that draws nothing (every curve
// unresolved). Lazy: it renders only in that rare state.

// With no `reason`, the drawn payload has no row: every row misses its X or all of its Y values
// (an all-blank X column draws nothing, and its axis has no range to show).
const NO_POINTS = "Nothing to draw: no row has both an X value and a Y value";

// The saved view's Y keys are all past the last channel (a deleted column, a stale `.dwk`): nothing is invented in their place.
const STALE_Y = "The saved view's Y column no longer exists: pick a Y column to plot";

export default function EmptyGraphNotice({ reason, staleY = false }: { reason?: string; staleY?: boolean }) {
  return (
    <div className="qzk-ds-meta" role="status" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
      {reason ?? (staleY ? STALE_Y : NO_POINTS)}
    </div>
  );
}
