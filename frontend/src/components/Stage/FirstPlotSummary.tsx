// "How this was plotted": the first plot's decisions (right-axis columns,
// columns left off, an automatic log Y) as a short line on the plot that
// outlives the import toast, with the rationale in an expandable detail and a
// "Review column roles" action into the existing role editors. Computed from
// the recorded inference stored with the dataset (lib/firstPlotSummary.ts), so
// it is also there after a project is saved and reopened, and a line is shown
// only while its decision is still in force. Mounted inside the lazy
// PlotReadouts chunk, so it costs no eager bytes; it sits in the row-range
// chip's corner (shell.css .qzk-fpchip) and wraps instead of overlapping.

import { useId, useRef, useState } from "react";

import { firstPlotSummary } from "../../lib/firstPlotSummary";
import { reviewColumnRoles } from "../../lib/reviewColumnRoles";
import { useActiveDataset, useApp } from "../../store/useApp";

export default function FirstPlotSummary() {
  const ds = useActiveDataset();
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const y2Keys = useApp((s) => s.y2Keys);
  const yScale = useApp((s) => s.yScale);
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const reviewRef = useRef<HTMLButtonElement>(null);
  const sum = ds ? firstPlotSummary(ds, { xKey, yKeys, y2Keys, yScale, hiddenChannels }) : null;
  if (!sum) return null;
  const headline = sum.lines.map((l) => l.text).join("; ");
  return (
    <div className="qzk-rowchip qzk-fpchip">
      <div className="qzk-glass qzk-result-chip qzk-fp" role="group" aria-label="How this was plotted">
        <button
          type="button"
          className="qzk-fp-toggle"
          aria-expanded={open}
          aria-controls={detailId}
          title={`How this was plotted: ${headline}`}
          onClick={() => setOpen(!open)}
        >
          <span className="g" aria-hidden="true">{open ? "▾" : "▸"}</span>
          <span className="v qzk-fp-text">{headline}</span>
        </button>
        <button type="button" ref={reviewRef} className="qzk-fp-review" onClick={() => reviewColumnRoles(reviewRef.current)}>
          Review column roles
        </button>
        {open && (
          <ul id={detailId} className="qzk-fp-detail">
            {sum.lines.map((l) => (
              <li key={l.text}>
                <strong>{l.text}.</strong> {l.why}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
