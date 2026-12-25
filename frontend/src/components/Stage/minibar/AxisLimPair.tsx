// The two range fields of one axis (the axis mini-bar and the Format panel's
// Selection section). A blank side is automatic for that side. Commits on
// Enter or on leaving the field, as one view step; a range that cannot be used
// is marked while it is typed and put back on leaving.

import { useState } from "react";

import type { HalfLim } from "../../../lib/axisLim";
import { limFieldDisplay, limFieldUnchanged, parseLimFields } from "../../../lib/axisLimFields";
import { commitTypedLim } from "../../../store/typedLimits";
import type { AxisId } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { NumberField } from "../../primitives/NumberField";

export default function AxisLimPair({ axis, name, width = 88 }: { axis: AxisId; name: (side: "minimum" | "maximum") => string; width?: number }) {
  const lim: HalfLim | null = useApp((s) => (axis === "x" ? s.xLim : axis === "y" ? s.yLim : s.y2Lim));
  const setY2Lim = useApp((s) => s.setY2Lim);
  const shown = (l: HalfLim | null): [string, string] => [limFieldDisplay(l, 0), limFieldDisplay(l, 1)];
  const [text, setText] = useState(() => shown(lim));
  // A range set elsewhere (a zoom, an undo) shows at once.
  const [seen, setSeen] = useState(lim);
  if (seen !== lim) {
    setSeen(lim);
    setText(shown(lim));
  }
  const parsed = parseLimFields(...text);
  // Y2 takes a fully fixed range or none (its store field has no half-open form).
  const half = axis === "y2" && parsed != null && (parsed[0] === null || parsed[1] === null);
  const why = parsed === undefined ? "Type two numbers, the lower one first. A blank side is automatic." : half ? "The right axis needs both ends, or neither." : null;

  const commit = (leaving: boolean) => {
    if (limFieldUnchanged(lim, ...text)) return; // untouched: keep the full-precision limit
    if (parsed === undefined || half) {
      if (leaving) setText(shown(lim));
      return;
    }
    if (axis === "y2") setY2Lim(parsed as [number, number] | null);
    else commitTypedLim(axis, parsed);
  };
  const field = (side: 0 | 1) => (
    <NumberField
      value={text[side]}
      width={width}
      placeholder="auto"
      aria-label={name(side === 0 ? "minimum" : "maximum")}
      aria-invalid={(why !== null && text[side].trim() !== "") || undefined}
      title={why ?? (text[side] || "Automatic")}
      onChange={(v) => setText(side === 0 ? [v, text[1]] : [text[0], v])}
      onBlur={(e) => {
        // Moving to the other end of the same range is not leaving it: "5 to 9" passes through "5 to auto" or "5 to 1".
        const next = e.relatedTarget as HTMLElement | null;
        commit(!(why !== null && next?.closest("[data-axis-lims]") && next.closest("[data-axis-lims]") === e.currentTarget.closest("[data-axis-lims]")));
      }}
      onKeyDown={(e) => e.key === "Enter" && commit(false)}
    />
  );
  return (
    <span className="qzk-sel-row" data-axis-lims="" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {field(0)}
      <span aria-hidden="true" style={{ color: "var(--text-faint)" }}>–</span>
      {field(1)}
    </span>
  );
}
