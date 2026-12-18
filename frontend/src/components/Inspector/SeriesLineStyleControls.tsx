// Line polish for one series (plan item 17, Origin's Plot Details › Line): the
// gap between the line and each symbol, whether the line is drawn behind or in
// front of the symbols, and the double (compound) line. All off by default and
// display-only. The canvas reads the fields in `lib/uplotLineStyle`, the export
// in `calc/figure_line_style.py`; neither applies to bars, stacks, steps, a
// spline or a size / colour map, so the row says so and stays out of the way.

import { lineStyleApplies, validLength } from "../../lib/lineStyleSanitize";
import type { DoubleKind, SeriesStyle } from "../../lib/types";
import { NumberField } from "../primitives/NumberField";
import { SegmentedControl } from "../primitives/SegmentedControl";

type Order = "behind" | "front";
const ORDER_OPTS: { value: Order; label: string; ariaLabel: string }[] = [
  { value: "behind", label: "Behind", ariaLabel: "Line behind the symbols" },
  { value: "front", label: "In front", ariaLabel: "Line in front of the symbols" },
];

const KIND_OPTS: { value: DoubleKind; label: string; ariaLabel: string }[] = [
  { value: "thin-thin", label: "══", ariaLabel: "Thin and thin" },
  { value: "thick-thin", label: "▬─", ariaLabel: "Thick and thin" },
  { value: "thin-thick", label: "─▬", ariaLabel: "Thin and thick" },
];

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
  /** The series draws symbols (the gap and the order are about them). */
  markers: boolean;
}

const grp = { display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" } as const;
const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;

export default function SeriesLineStyleControls({ channel, style, setSeriesStyle, markers }: Props) {
  if (style.width === 0) return null;
  if (!lineStyleApplies(style)) {
    // Say why the options are not here instead of leaving them out (a bar, a stack, a connect or a step has no such line).
    return style.doubleLine != null || style.symbolGap != null || style.lineFront ? (
      <div className="qzk-ds-meta" style={{ marginTop: 8, whiteSpace: "normal" }}>
        Gap, double line and order are drawn on a plain line only (not with bars, stacks, a connect or a step): they are kept but not drawn.
      </div>
    ) : null;
  }
  const length = (key: "symbolGap" | "doubleLine") => (v: string) => {
    const n = Number(v);
    if (v.trim() === "" || n === 0) setSeriesStyle(channel, { [key]: undefined });
    else if (validLength(n)) setSeriesStyle(channel, { [key]: n }, `${key}:${channel}`);
  };
  return (
    <>
    <div style={row}>
      <span className="qzk-field-lbl" style={{ margin: 0 }}>Line</span>
      {markers && (
        <span style={grp}>
          <span className="qzk-ds-meta">gap</span>
          <NumberField
            value={style.symbolGap != null ? String(style.symbolGap) : ""} width={44} placeholder="0" unit="pt"
            aria-label="Gap between line and symbol" presets="gap" title="The line stops this far short of each symbol (0 = none)"
            onChange={length("symbolGap")}
          />
        </span>
      )}
      <span style={grp}>
      <span className="qzk-ds-meta">double line</span>
      <NumberField
        value={style.doubleLine != null ? String(style.doubleLine) : ""} width={44} placeholder="0" unit="pt"
        aria-label="Double line separation" title="Draw two parallel strokes this far apart (0 = a single line)"
        onChange={length("doubleLine")}
      />
      </span>
      {style.doubleLine != null && (
        <SegmentedControl<DoubleKind>
          options={KIND_OPTS}
          aria-label="Double line kind"
          value={style.doubleKind ?? "thin-thin"}
          onChange={(v) => setSeriesStyle(channel, { doubleKind: v === "thin-thin" ? undefined : v })}
        />
      )}
    </div>
      {markers && (
        <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Order</span>
        <SegmentedControl<Order>
          options={ORDER_OPTS}
          aria-label="Line order against symbols"
          value={style.lineFront ? "front" : "behind"}
          onChange={(v) => setSeriesStyle(channel, { lineFront: v === "front" ? true : undefined })}
        />
        </div>
      )}
    </>
  );
}
