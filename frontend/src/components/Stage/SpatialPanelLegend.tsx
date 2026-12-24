// A read-only legend for one decoded spatial panel. The panel resolver owns
// the text/style/position contract; this component only renders it with the
// same swatch primitive as the ordinary PlotLegend, so line+symbol curves do
// not degrade to a line-only key in multi-panel Origin figures.

import { useLayoutEffect, useRef, type CSSProperties } from "react";

import { NOTE_PAD_PX, shiftInto } from "../../lib/noteKeepInFrame";
import { resolveDrawColor } from "../../lib/contrastColor";
import type { SeriesStyle } from "../../lib/types";
import { frameAnchorStyle } from "../../lib/uplotFrameVars";
import { RichText } from "../primitives";
import LegendSample from "./LegendSample";
import { observeResize } from "../../lib/ownDocument";

export interface SpatialLegendEntry {
  label: string;
  style?: SeriesStyle;
  /** Index in this panel's DISPLAY order, used for the shared series palette. */
  displayIndex: number;
}

export interface SpatialPanelLegendProps {
  entries: SpatialLegendEntry[];
  title?: string;
  frameXY?: [number, number];
  columns?: number;
  isDarkBg?: boolean;
  inkColor?: string;
}

function swatchColor(
  entry: SpatialLegendEntry,
  isDarkBg: boolean,
  inkColor: string | undefined,
): string {
  const override = entry.style?.color;
  if (!override) return `var(--series-${(entry.displayIndex % 8) + 1})`;
  if (override.startsWith("--")) return `var(${override})`;
  return resolveDrawColor(override, isDarkBg, inkColor);
}

/** A row too wide for its panel takes fewer columns, as the export's does: an entry never breaks inside a word. */
function fitColumns(el: HTMLElement, columns: number): void {
  const wraps = () => [...el.querySelectorAll<HTMLElement>(".it")].some((it) => it.offsetHeight > 1.7 * parseFloat(getComputedStyle(it).fontSize));
  for (let n = columns; n > 0; n--) {
    el.style.setProperty("--lg-n", String(n));
    if (!wraps()) return;
  }
}

export default function SpatialPanelLegend({
  entries: allEntries,
  title,
  frameXY,
  columns,
  isDarkBg = true,
  inkColor,
}: SpatialPanelLegendProps) {
  // An empty label has no row, as in PlotLegend and the export's legend.
  const entries = allEntries.filter((entry) => entry.label !== "");
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef("");
  useLayoutEffect(() => {
    const el = ref.current;
    const n = frameXY && frameXY[1] < 0 ? -frameXY[1] : columns; // above the frame the place carries the columns
    if (!el || !n) return;
    const run = () => fitColumns(el, n);
    run();
    const ro = observeResize([el], run); // the panel may be laid out, and the legend narrowed, after this
    return () => ro();
  });
  // an Origin legend that starts inside the plot frame and runs over its edge is drawn moved back inside (drawing only)
  useLayoutEffect(() => {
    const el = ref.current;
    const layer = el?.parentElement;
    const over = layer?.parentElement?.querySelector(".u-over");
    if (!el || !layer || !over) return;
    const run = () => {
      el.style.translate = "";
      const b = el.getBoundingClientRect();
      const f = over.getBoundingClientRect();
      if (b.left < f.left - 1 || b.left > f.right || b.top < f.top - 1 || b.top > f.bottom) return;
      const dx = shiftInto(b.left, b.width, f.left + NOTE_PAD_PX, f.right - NOTE_PAD_PX);
      const dy = shiftInto(b.top, b.height, f.top + NOTE_PAD_PX, f.bottom - NOTE_PAD_PX);
      if (dx || dy) el.style.translate = `${dx}px ${dy}px`;
      // the plot's notes keep clear of this legend: they are drawn again once it stands (or moves)
      const key = `${b.left}${b.top}${b.width}${b.height}${dx}${dy}`;
      if (key !== seen.current) {
        seen.current = key;
        layer.parentElement?.parentElement?.querySelectorAll(".uplot").forEach((e) => (e as { qzPlot?: { redraw(r?: boolean): void } }).qzPlot?.redraw(false)); // any panel under this one too
      }
    };
    run();
    const ro = observeResize([layer, el], run);
    return () => ro();
  });
  if (!title && entries.length === 0) return null;
  return (
    <div
      ref={ref}
      className={`qzk-glass qzk-legend qzk-spatial-legend ${frameXY ? "" : "ne"}`}
      style={{ ...(columns && { "--lg-n": columns }), ...(frameXY && frameAnchorStyle(frameXY)) } as CSSProperties}
      aria-label="Plot legend"
    >
      {title ? (
        <div className="it qzk-legend-title">
          <RichText text={title} />
        </div>
      ) : null}
      {entries.map((entry, i) => (
        <div className="it" key={`${entry.displayIndex}-${entry.label}-${i}`} data-display={entry.displayIndex}>
          <LegendSample color={swatchColor(entry, isDarkBg, inkColor)} style={entry.style} />
          <span className="qzk-legend-label" title={entry.label}><RichText text={entry.label} /></span>
        </div>
      ))}
    </div>
  );
}
