// The note at the foot of the grid that says merged blocks and graph pictures are hidden by the current view (a sort, a filter or a hidden column
// separates their cells), so a value is never shown over rows it is not the value of.

export default function MergeNote({ merged, pictures }: { merged: number; pictures: number }) {
  if (merged + pictures === 0) return null;
  const parts = [merged > 0 && `${merged} merged block${merged === 1 ? "" : "s"}`, pictures > 0 && `${pictures} graph picture${pictures === 1 ? "" : "s"}`].filter(Boolean);
  const n = merged + pictures;
  return (
    <div style={{ position: "sticky", bottom: 0, left: 0, height: 0, zIndex: 3 }}>
      <div className="qzk-merge-note" role="status" style={{ position: "absolute", left: 0, bottom: 0, padding: "2px 10px", fontSize: "var(--font-size-xs)", background: "var(--surface-2)", color: "var(--text-dim)" }}>
        {parts.join(" and ")} {n === 1 ? "is" : "are"} hidden: the current sort, filter or hidden column separates {n === 1 ? "its" : "their"} cells.
      </div>
    </div>
  );
}
