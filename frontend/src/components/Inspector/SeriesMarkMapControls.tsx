// Data-driven marks for one series (gap audit 3, N5 + N6) — marker size from a
// column, drop lines to an axis and rug marks (the line connect moved to the Line tab, `SeriesConnectControl`). Shared by the
// Inspector's Series style card and the Plot Details dialog (same pattern as
// `SeriesSymbolErrorControls`), and lazy with both: the canvas reads the fields
// in `colorscatter` / `uplotDropLines` / `uplotSpline`, the export in
// `calc/figure_sizes.py` / `calc/figure_marks.py`.

import { marksFailed, useMarksVersion } from "../../lib/marksLoader";
import { RUG_LENGTH, RUG_OPACITY } from "../../lib/statCdf";
import { DEFAULT_SIZE_RANGE, sizeRange } from "../../lib/sizescatter";
import type { DropLines, SeriesStyle } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { Checkbox } from "../primitives/Checkbox";
import BufferedNumberField from "../primitives/BufferedNumberField";
import { NumberField } from "../primitives/NumberField";
import { Select } from "../primitives";
import SeriesDropLookControls from "./SeriesDropLookControls";
import { useEffectiveComposition } from "../Stage/useEffectiveComposition";
import { ARRANGEMENT_NOTICES } from "./seriesArrangementNotice";

const RUGS: { value: DropLines | "none"; label: string }[] = [
  { value: "none", label: "None" },
  { value: "x", label: "On X axis" },
  { value: "y", label: "On Y axis" },
  { value: "both", label: "Both axes" },
];

const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;

const DROPS: { value: DropLines | "none"; label: string }[] = [
  { value: "none", label: "None" },
  { value: "x", label: "To X axis" },
  { value: "y", label: "To Y axis" },
  { value: "both", label: "Both axes" },
];

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

export default function SeriesMarkMapControls({ channel, style, setSeriesStyle: apply }: Props) {
  const active = useApp((s) => s.datasets.find((d) => d.id === s.activeId) ?? null);
  const data = active?.data;
  const setStatus = useApp((s) => s.setStatus);
  const notice = ARRANGEMENT_NOTICES[useEffectiveComposition(active)?.kind ?? ""];
  const hit = (s: Partial<SeriesStyle>) => s.sizeBy != null || (!notice?.sizeOnly && (!!s.dropLines || !!s.rug));
  // Marks the arrangement cannot draw: say so in the plot status too.
  const setSeriesStyle: Props["setSeriesStyle"] = (ch, patch, coalesce) => {
    apply(ch, patch, coalesce);
    if (notice && hit(patch)) setStatus(notice.text);
  };
  const labels = data?.labels ?? [];
  const others = labels.map((lab, i) => ({ i, lab })).filter(({ i }) => i !== channel);
  const [minPx, maxPx] = sizeRange(style.sizeRange);
  const setRange = (which: 0 | 1) => (v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return;
    const next: [number, number] = which === 0 ? [n, maxPx] : [minPx, n];
    if (next[0] <= next[1]) setSeriesStyle(channel, { sizeRange: next });
  };
  useMarksVersion(); // the "could not load" notice appears when the load settles
  return (
    <>
      <div style={row}>
        <Checkbox
          checked={style.sizeBy != null}
          onChange={(c) => setSeriesStyle(channel, { sizeBy: c ? (others[0]?.i ?? channel) : undefined, sizeRange: undefined, sizeMin: undefined, sizeMax: undefined, sizeScale: undefined })}
        >
          Size by
        </Checkbox>
        {style.sizeBy != null && (
          <>
            <Select
              aria-label="Size-by channel"
              title="Column that sets each marker's size"
              options={labels.map((lab, i) => ({ value: String(i), label: lab }))}
              value={String(style.sizeBy)}
              onChange={(e) => setSeriesStyle(channel, { sizeBy: Number(e.target.value) })}
            />
          </>
        )}
      </div>
      {style.sizeBy != null && (
        <div style={row}>
          <span className="qzk-field-lbl" style={{ margin: 0 }}>Column range</span>
          <BufferedNumberField aria-label="Size-by column minimum" width={80} placeholder="column min" value={style.sizeMin} onValue={(v) => setSeriesStyle(channel, { sizeMin: v })} />
          <span className="qzk-ds-meta">to</span>
          <BufferedNumberField aria-label="Size-by column maximum" width={80} placeholder="column max" value={style.sizeMax} onValue={(v) => setSeriesStyle(channel, { sizeMax: v })} />
          <Select
            aria-label="Size scale" title="How the position along the range sets the size: linear, or through a square root so the area grows with the value"
            options={[{ value: "linear", label: "Linear" }, { value: "sqrt", label: "Square root" }]} value={style.sizeScale ?? "linear"}
            onChange={(e) => setSeriesStyle(channel, { sizeScale: e.target.value === "sqrt" ? "sqrt" : undefined })}
          />
        </div>
      )}
      {style.sizeBy != null && (
        <div style={row}>
          <span className="qzk-field-lbl" style={{ margin: 0 }}>Size</span>
          <NumberField
            aria-label="Smallest marker size" presets="symbol" title="Marker size at the column's minimum, in points in the export" unit="pt" width={44}
            value={String(minPx)} placeholder={String(DEFAULT_SIZE_RANGE[0])} onChange={setRange(0)}
          />
          <span className="qzk-ds-meta">–</span>
          <NumberField
            aria-label="Largest marker size" presets="symbol" title="Marker size at the column's maximum, in points in the export" unit="pt" width={44}
            value={String(maxPx)} placeholder={String(DEFAULT_SIZE_RANGE[1])} onChange={setRange(1)}
          />
        </div>
      )}
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Drop lines</span>
        <Select
          aria-label="Drop lines"
          options={DROPS}
          value={style.dropLines ?? "none"}
          onChange={(e) => setSeriesStyle(channel, { dropLines: e.target.value === "none" ? undefined : (e.target.value as DropLines) })}
        />
      </div>
      {style.dropLines && (
        <SeriesDropLookControls style={style} set={(patch, coalesce) => setSeriesStyle(channel, patch, coalesce)} />
      )}
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Rug</span>
        <Select
          aria-label="Rug marks"
          options={RUGS}
          value={style.rug ?? "none"}
          onChange={(e) => setSeriesStyle(channel, { rug: e.target.value === "none" ? undefined : (e.target.value as DropLines) })}
        />
        {style.rug && (
          <>
            <BufferedNumberField
              aria-label="Rug length" value={style.rugLength ?? RUG_LENGTH.default} min={RUG_LENGTH.min} max={RUG_LENGTH.max}
              required onValue={(v) => setSeriesStyle(channel, { rugLength: v })}
            />
            <BufferedNumberField
              aria-label="Rug opacity" value={style.rugOpacity ?? RUG_OPACITY.default} min={RUG_OPACITY.min} max={RUG_OPACITY.max}
              required onValue={(v) => setSeriesStyle(channel, { rugOpacity: v })}
            />
          </>
        )}
      </div>
      {style.stack && (
        <div style={row}>
          <Checkbox
            checked={!!style.stackTotal} title="Label the running total of the stack at this series' top edge: tick it on the top series"
            onChange={(c) => setSeriesStyle(channel, { stackTotal: c ? true : undefined })}
          >
            Stack total
          </Checkbox>
        </div>
      )}
      {notice && hit(style) && (
        <div className="qzk-ds-meta" role="status" style={{ marginTop: 4, color: "var(--warn, var(--text-faint))", whiteSpace: "normal" }}>
          {notice.text}
        </div>
      )}
      {marksFailed() && (style.dropLines || style.sizeBy != null) && (
        <div className="qzk-helptext" role="status" style={{ marginTop: 4, color: "var(--warn, var(--text-faint))", whiteSpace: "normal" }}>
          The drop-line / size-by code could not be loaded, so this series is drawn plain. Reload to retry.
        </div>
      )}
    </>
  );
}
