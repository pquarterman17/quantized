// Line transparency of one curve, in percent (plan item 55, Origin's Line > Transparency): 0 = opaque, 100 =
// invisible. Stored as the line's opacity (`SeriesStyle.lineAlpha`, 0..1) so it reads like `markerAlpha`; the
// canvas strokes with it (`lib/uplotSeries.ts`), the legend swatch and the export follow (`calc/figure_line_alpha.py`).
// The line only: symbols, fills and error bars keep their own opacity. A curve without a line (bars, no line)
// has nothing to fade, so the field says so instead of doing nothing.

import { validLineAlpha } from "../../lib/lineStyleSanitize";
import type { SeriesStyle } from "../../lib/types";
import { NumberField } from "../primitives/NumberField";

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

/** The transparency (percent) a stored opacity stands for, or "" when it is opaque. */
export const transparencyOf = (style: SeriesStyle): string =>
  validLineAlpha(style.lineAlpha) ? String(Math.round((1 - style.lineAlpha) * 1000) / 10) : "";

export default function SeriesLineAlphaControl({ channel, style, setSeriesStyle }: Props) {
  const why = style.bars ? "Bars have no line to fade: set the fill's opacity on the Fill and bars tab." : style.width === 0 ? "This curve draws no line." : null;
  const set = (v: string) => {
    const n = Number(v);
    if (v.trim() === "" || n === 0) setSeriesStyle(channel, { lineAlpha: undefined }, `lineAlpha:${channel}`);
    else if (Number.isFinite(n) && n > 0 && n <= 100) setSeriesStyle(channel, { lineAlpha: Math.round((1 - n / 100) * 1000) / 1000 }, `lineAlpha:${channel}`);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
      <span className="qzk-field-lbl" style={{ margin: 0 }}>Transparency</span>
      <NumberField
        value={transparencyOf(style)} width={52} placeholder="0" unit="%" disabled={why != null}
        aria-label="Line transparency" title={why ?? "0 = opaque, 100 = invisible. The line only: symbols and fills keep their own."}
        onChange={set}
      />
      {why && <span className="qzk-ds-meta">{why}</span>}
    </div>
  );
}
