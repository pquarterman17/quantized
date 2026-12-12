// "How this was plotted": the first plot's decisions (right-axis columns,
// columns left off, an automatic log Y) behind a small button in the plot
// window's title bar, so they outlive the import toast without a word of text
// ever sitting on the figure. The button opens a popover (portalled to the
// body, so the title bar's clipping never cuts it and it covers the plot only
// while open) with one row per decision, its rationale, and "Review column
// roles" into the existing role editors. Computed from the recorded inference
// stored with the dataset (lib/firstPlotSummary.ts): it is there after a
// project is saved and reopened, and a line is shown only while its decision
// is still in force. Lives in the lazy PlotWindowFrame chunk: no eager bytes.

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Z } from "../../lib/layers";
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
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const sum = ds ? firstPlotSummary(ds, { xKey, yKeys, y2Keys, yScale, hiddenChannels }) : null;
  const open = at !== null && sum !== null;

  const close = (refocus: boolean) => {
    setAt(null);
    if (refocus) btn.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    pop.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    const away = () => close(false);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", away);
    };
  }, [open]);

  if (!sum) return null;
  const toggle = () => {
    if (open) return close(true);
    const r = btn.current!.getBoundingClientRect();
    const w = Math.min(416, window.innerWidth - 16);
    setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: r.bottom + 4 });
  };
  return (
    <>
      <button
        type="button"
        ref={btn}
        className="qzk-fp-btn"
        aria-label="How this was plotted"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title="How this was plotted"
        onPointerDown={(e) => e.stopPropagation()} // never starts a window drag
        onDoubleClick={(e) => e.stopPropagation()} // never maximizes
        onClick={toggle}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
      {open &&
        createPortal(
          <div id={id} ref={pop} tabIndex={-1} role="region" aria-label="How this was plotted" className="qzk-glass qzk-fp-pop" style={{ left: at.left, top: at.top, zIndex: Z.modalPopover }}>
            <ul className="qzk-fp-list">
              {sum.lines.map((l) => (
                <li key={l.text}>
                  <strong>{l.text}</strong>
                  <span>{l.why}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="qz-btn qz-sm"
              onClick={() => {
                close(false);
                reviewColumnRoles(btn.current);
              }}
            >
              Review column roles
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
