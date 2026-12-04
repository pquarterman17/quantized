// Fill (MAIN #13) + colour-mapped scatter (MAIN #14) controls for one
// SeriesStyleCard row. Extracted from SeriesStyleCard.tsx to keep that
// component under the ~400-line ceiling — these two features each need a
// picker over the OTHER channels (fill's `vs` target / colorBy's z channel),
// which is enough extra markup to earn its own file.

import { COLORMAPS, type ColormapName } from "../../lib/colormap";
import type { SeriesStyle } from "../../lib/types";
import { Checkbox } from "../primitives/Checkbox";
import { useApp } from "../../store/useApp";
import { NumberField } from "../primitives/NumberField";
import { Select } from "../primitives";

const COLORMAP_NAMES = Object.keys(COLORMAPS) as ColormapName[];

type FillMode = "none" | "under" | "axis" | "value" | "between";

function fillMode(style: SeriesStyle): FillMode {
  const { fill, fillBase } = style;
  if (fill === "under") return fillBase === "axis" ? "axis" : typeof fillBase === "number" ? "value" : "under";
  if (fill && fill !== "none") return "between";
  return "none";
}

export default function SeriesFillColorControls({
  channel,
  style,
  labels,
  setSeriesStyle,
  nextChannel,
}: {
  channel: number;
  style: SeriesStyle;
  /** Every channel's label, in dataset-channel-index order — the `vs`/
   *  `colorBy` picker source. */
  labels: readonly string[];
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>) => void;
  /** The plotted channel drawn after this one: where "Between" starts. */
  nextChannel?: number;
}) {
  const mode = fillMode(style);
  const nextCurve = nextChannel !== undefined && nextChannel !== channel ? nextChannel : (labels.findIndex((_, i) => i !== channel));
  const log = useApp((s) => (s.y2Keys?.includes(channel) ? (s.y2Scale ?? s.yScale) : s.yScale) === "log");
  const vsChannel = typeof style.fill === "object" ? style.fill.vs : undefined;
  const otherChannels = labels.map((lab, i) => ({ i, lab })).filter(({ i }) => i !== channel);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>
          Fill
        </span>
        <Select
          aria-label="Fill"
          options={[
            { value: "none", label: "None" },
            { value: "under", label: "Under (to zero)" },
            { value: "axis", label: "Under (to the axis)" },
            { value: "value", label: "Under (to a value)" },
            { value: "between", label: "Between…" },
          ]}
          value={mode}
          onChange={(e) => {
            const next = e.target.value as FillMode;
            // "None" clears the override entirely (undefined), matching the
            // width/line/marker "unset = default" convention above — not the
            // "none" literal, which is only ever produced by an external
            // source (an Origin-applied figure, a .dwk round-trip) needing an
            // explicit "no fill" distinct from "unset".
            if (next === "none") setSeriesStyle(channel, { fill: undefined, fillBase: undefined });
            else if (next === "under") setSeriesStyle(channel, { fill: "under", fillBase: undefined });
            else if (next === "axis") setSeriesStyle(channel, { fill: "under", fillBase: "axis" });
            else if (next === "value") setSeriesStyle(channel, { fill: "under", fillBase: typeof style.fillBase === "number" ? style.fillBase : 0 });
            else setSeriesStyle(channel, { fill: { vs: nextCurve }, fillBase: undefined });
          }}
        />
        {mode === "value" && (
          <NumberField
            aria-label="Fill down to" title="The Y value the area runs down to" width={64} unit="Y"
            value={String(style.fillBase)}
            onChange={(v) => { const n = Number(v); if (v.trim() !== "" && Number.isFinite(n)) setSeriesStyle(channel, { fillBase: n }); }}
          />
        )}
        {mode === "between" && otherChannels.length > 0 && (
          <Select
            title="Fill against"
            options={otherChannels.map(({ i, lab }) => ({ value: String(i), label: lab }))}
            value={String(vsChannel ?? otherChannels[0].i)}
            onChange={(e) => setSeriesStyle(channel, { fill: { vs: Number(e.target.value) } })}
          />
        )}
      </div>

      {style.fill === "under" && style.stack && (
        <div className="qzk-ds-meta" style={{ marginTop: 4 }}>A stacked area runs between its two running totals; the baseline does not apply.</div>
      )}
      {style.fill === "under" && !style.stack && log && mode === "value" && Number(style.fillBase) <= 0 && (
        <div className="qzk-ds-meta" role="status" style={{ marginTop: 4 }}>
          A baseline at or below zero cannot be drawn on a log axis: the fill runs down to the bottom of the axis.
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
        <Checkbox
          checked={style.colorBy != null}
          onChange={(c) =>
            setSeriesStyle(channel, {
              colorBy: c ? (otherChannels[0]?.i ?? channel) : undefined,
            })
          }
        >
          Color by
        </Checkbox>
        {style.colorBy != null && (
          <>
            <Select
              title="Color-by channel"
              options={labels.map((lab, i) => ({ value: String(i), label: lab }))}
              value={String(style.colorBy)}
              onChange={(e) => setSeriesStyle(channel, { colorBy: Number(e.target.value) })}
            />
            <Select
              title="Colormap"
              options={COLORMAP_NAMES.map((c) => ({ value: c, label: c }))}
              value={style.colormap ?? "viridis"}
              onChange={(e) => setSeriesStyle(channel, { colormap: e.target.value as ColormapName })}
            />
          </>
        )}
      </div>

      <div style={{ marginTop: 8 }}>
        <Checkbox
          checked={!!style.rowStates}
          onChange={(c) => setSeriesStyle(channel, { rowStates: c || undefined })}
        >
          Use row states
        </Checkbox>
      </div>
    </>
  );
}
