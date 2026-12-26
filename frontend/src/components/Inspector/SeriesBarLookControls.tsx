// The look of a bar or an area (wave 50, Origin's Plot Details > Pattern): fill colour and opacity, fill pattern with its colour, line
// width and spacing, the border (colour, none, width) and the bar width, for one series. Lives in the curve popup's "Fill and bars" tab
// (the owner's rule: popups edit plot objects). Canvas `lib/barLook.ts`, export `calc/figure_bar_look.py`; one pattern list
// (`lib/fillPattern.ts`). Where an option cannot apply it is disabled with the reason: a border and the bar width are a bar's, an area
// has neither (its line is the series' stroke), and a series that is neither has nothing to fill.

import { resolveToHex } from "../../lib/color";
import { DEFAULT_PATTERN_GAP, DEFAULT_PATTERN_WIDTH, MAX_PATTERN_GAP, MAX_PATTERN_WIDTH, MIN_PATTERN_GAP } from "../../lib/fillPattern";
import { seriesColor } from "../../lib/seriesStyleCycle";
import type { FillPattern, SeriesStyle } from "../../lib/seriesStyleTypes";
import { Checkbox } from "../primitives/Checkbox";
import { NumberField } from "../primitives/NumberField";
import type { SizePresetKind } from "../../lib/sizePresets";
import IconSelect from "../primitives/IconSelect";
import { patternOptions } from "../primitives/iconPictures";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
  /** The colour the curve is drawn in when it has none of its own, for the wells. */
  drawnColor?: string;
  /** A series of the Stat Stage's bar chart: its bar width is the chart's layout, not a value of the series. */
  statBar?: boolean;
}

const PATTERN_OPTIONS = patternOptions();
const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;
const swatch = { width: 24, height: 22, padding: 0, border: "1px solid var(--border)" } as const;
const NONE = "none";
const hexOf = (c: string | undefined, fallback: string): string => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback);

function Well({ label, value, fallback, off, onChange }: { label: string; value?: string; fallback: string; off?: boolean; onChange: (c: string | undefined) => void }) {
  return (
    <>
      <input
        type="color" aria-label={label} title={`${label} (default: the series colour)`} disabled={off}
        value={hexOf(value, fallback)} onChange={(e) => onChange(e.target.value)} style={swatch}
      />
      {value && value !== NONE && !off && (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)} aria-label={`${label}: series colour`}><span className="qzk-auto-chip">Auto</span></Button>
      )}
    </>
  );
}

/** A number box for a style key: empty = unset, out of range = ignored (the value stays as it was). */
function Num({ label, title, value, lo, hi, scale = 1, unit, placeholder, off, presets, onSet }: {
  presets?: SizePresetKind; label: string; title: string; value: number | undefined; lo: number; hi: number; scale?: number; unit: string; placeholder: string; off?: boolean;
  onSet: (v: number | undefined) => void;
}) {
  return (
    <NumberField
      value={value != null ? String(Math.round(value * scale * 1000) / 1000) : ""} width={52} placeholder={placeholder} unit={unit} presets={presets}
      aria-label={label} title={title} disabled={off}
      onChange={(v) => {
        const n = Number(v);
        if (v.trim() === "") onSet(undefined);
        else if (Number.isFinite(n) && n >= lo && n <= hi) onSet(n / scale);
      }}
    />
  );
}

export default function SeriesBarLookControls({ channel, style, setSeriesStyle, drawnColor, statBar }: Props) {
  const isHist = !!style.hist; // a histogram series is drawn as bars (`lib/histSeries.ts`): fill, pattern and border apply
  const isBar = !!style.bars || isHist;
  const isArea = !isBar && !!style.fill && style.fill !== "none";
  const filled = isBar || isArea;
  const series = hexOf(resolveToHex(style.color ? seriesColor(channel, style) : (drawnColor ?? seriesColor(channel))) ?? undefined, "#8b5cf6");
  const set = (patch: Partial<SeriesStyle>, coalesce?: string) => setSeriesStyle(channel, patch, coalesce);
  const noFill = style.fillColor === NONE;
  const noEdge = style.edgeColor === NONE;
  const pattern: FillPattern = style.fillPattern ?? "none";
  const why = !filled ? "Turn on Bars or a Fill above to style the fill, pattern and border." : null;
  const noBorder = !isBar ? "A border and the bar width belong to bars; an area's outline is its line (Line tab)." : null;
  const noWidth = noBorder ?? (statBar ? "The chart's layout sets the width of its bars." : isHist ? "The bars of a histogram are as wide as their bins: set the bin width above." : null);
  return (
    <div role="group" aria-label="Fill look" style={{ marginTop: 10 }}>
      {why && <div className="qzk-ds-meta" style={{ marginTop: 6 }}>{why}</div>}
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Fill colour</span>
        <Well label="Fill colour" value={style.fillColor} fallback={series} off={!filled || noFill} onChange={(c) => set({ fillColor: c }, c && `fill-color:${channel}`)} />
        <Checkbox checked={noFill} disabled={!filled} ariaLabel="No fill" onChange={(c) => set({ fillColor: c ? NONE : undefined })}>None</Checkbox>
        <span className="qzk-ds-meta">opacity</span>
        <Num
          label="Fill opacity" title={`Fill opacity (default ${isArea ? 25 : 70} %; the border and the pattern stay opaque)`} unit="%" placeholder={isArea ? "25" : "70"}
          value={style.fillAlpha} lo={0} hi={100} scale={100} off={!filled || noFill} onSet={(v) => set({ fillAlpha: v })}
        />
      </div>
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Pattern</span>
        <IconSelect
          aria-label="Fill pattern" disabled={!filled} value={pattern} options={PATTERN_OPTIONS}
          onChange={(v) => set({ fillPattern: v === "none" ? undefined : (v as FillPattern) })}
        />
        <Well label="Pattern colour" value={style.patternColor} fallback={series} off={!filled || pattern === "none"} onChange={(c) => set({ patternColor: c }, c && `pattern-color:${channel}`)} />
        <Num
          label="Pattern line width" presets="line" title={`Width of the pattern's lines, points (default ${DEFAULT_PATTERN_WIDTH})`} unit="pt" placeholder={String(DEFAULT_PATTERN_WIDTH)}
          value={style.patternWidth} lo={0.01} hi={MAX_PATTERN_WIDTH} off={!filled || pattern === "none"} onSet={(v) => set({ patternWidth: v })}
        />
        <span className="qzk-ds-meta">spacing</span>
        <Num
          label="Pattern spacing" presets="gap" title={`Distance between the pattern's lines, points, ${MIN_PATTERN_GAP} to ${MAX_PATTERN_GAP}; the export draws the nearest 12 / n (default ${DEFAULT_PATTERN_GAP})`}
          unit="pt" placeholder={String(DEFAULT_PATTERN_GAP)} value={style.patternGap} lo={MIN_PATTERN_GAP} hi={MAX_PATTERN_GAP} off={!filled || pattern === "none"}
          onSet={(v) => set({ patternGap: v })}
        />
      </div>
      <div style={row} title={noBorder ?? undefined}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Border</span>
        <Well label="Border colour" value={style.edgeColor} fallback={series} off={!isBar || noEdge} onChange={(c) => set({ edgeColor: c }, c && `edge-color:${channel}`)} />
        <Checkbox checked={noEdge} disabled={!isBar} ariaLabel="No border" onChange={(c) => set({ edgeColor: c ? NONE : undefined })}>None</Checkbox>
        <span className="qzk-ds-meta">width</span>
        <Num
          label="Border width" presets="line" title="Border width, points (default: the line width)" unit="pt" placeholder="1.5"
          value={style.edgeWidth} lo={0} hi={20} off={!isBar || noEdge} onSet={(v) => set({ edgeWidth: v })}
        />
      </div>
      <div style={row} title={noWidth ?? undefined}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Bar width</span>
        <Num
          label="Bar width" title="Share of the slot a bar fills, 5 to 100 % (default 60 %)" unit="%" placeholder="60"
          value={style.barWidth} lo={5} hi={100} scale={100} off={!isBar || !!statBar || isHist} onSet={(v) => set({ barWidth: v })}
        />
      </div>
      {isBar && !why && <div className="qzk-ds-meta" style={{ marginTop: 6 }}>The series colour stays the curve&rsquo;s own (legend, other releases); these draw the bar.</div>}
    </div>
  );
}
