// The colour scale of "Color by" (wave 53, Origin's Symbol > Color Map): every palette the maps use (the named ones, reversed),
// the column range to map (minimum and maximum, default the column's own), the number of colour bands, the colours below the range,
// above it and for missing values, the centre of a diverging palette, and the colour key's title and visibility. Edits the curve's
// `colorScale` (and `colormap` for the four older palettes) over the popup's draft or the live setter; `lib/colorScale.ts` resolves it
// for the canvas and the export. Only the older named colormap is set until one of the extras is.

import { COLORMAPS, type ColormapName } from "../../lib/colormap";
import { cleanColorScale, type ColorScaleLook, LEVELS_RANGE } from "../../lib/colorScale";
import { PALETTE_CHOICES } from "../../lib/mapLook";
import type { SeriesStyle } from "../../lib/types";
import BufferedNumberField from "../primitives/BufferedNumberField";
import { Checkbox } from "../primitives/Checkbox";
import { Select } from "../primitives";
import { useApp } from "../../store/useApp";
import { useEffectiveComposition } from "../Stage/useEffectiveComposition";

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>) => void;
}

const row = { display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" } as const;

function EndColour({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <Checkbox checked={value !== undefined} onChange={(on) => onChange(on ? "#808080" : undefined)}>{label}</Checkbox>
      <input type="color" aria-label={`${label} colour`} disabled={value === undefined} value={value ?? "#808080"} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

export default function ColorScaleControls({ channel, style, setSeriesStyle }: Props) {
  const look: ColorScaleLook = cleanColorScale(style.colorScale) ?? {};
  const palette = look.palette ?? {};
  const choice = palette.name ?? style.colormap ?? "viridis";
  const diverging = PALETTE_CHOICES.find((c) => c.key === choice)?.diverging === true;
  const warn = PALETTE_CHOICES.find((c) => c.key === choice)?.warn;
  const write = (patch: Partial<ColorScaleLook>, colormap?: ColormapName) =>
    setSeriesStyle(channel, { colorScale: cleanColorScale({ ...look, ...patch }), ...(colormap ? { colormap } : {}) });
  const setPalette = (p: Partial<NonNullable<ColorScaleLook["palette"]>>) => write({ palette: { ...palette, ...p } });
  const pick = (key: string) => {
    const { name: _name, ...rest } = palette;
    void _name;
    if (key in COLORMAPS) write({ palette: rest }, key as ColormapName);
    else write({ palette: { ...rest, name: key } });
  };
  const bar = look.bar ?? {};
  const kind = useEffectiveComposition(useApp((s) => s.datasets.find((d) => d.id === s.activeId) ?? null))?.kind;
  const off = kind === "facet" || kind === "spatial"; // those arrangements draw no colour scale (their export says so too)
  return (
    <fieldset disabled={off} style={{ display: "flex", flexDirection: "column", border: 0, padding: 0, margin: 0, minWidth: 0 }} aria-label="Color scale">
      {off && <div className="qzk-helptext" role="note">The color scale is drawn on a single plot and on x-break panels, not in facet grids or multi-panel cells (the export says so too).</div>}
      <div style={row}>
        <Select title="Colormap" options={PALETTE_CHOICES.map((c) => ({ value: c.key, label: c.label }))} value={choice} onChange={(e) => pick(e.target.value)} />
        <Checkbox checked={palette.reverse === true} onChange={(c) => setPalette({ reverse: c || undefined })}>Reversed</Checkbox>
      </div>
      {warn && <div className="qzk-helptext" role="note">{warn}</div>}
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Range</span>
        <BufferedNumberField aria-label="Color scale minimum" width={90} placeholder="column min" value={look.min} onValue={(min) => write({ min })} />
        <span className="qzk-ds-meta">to</span>
        <BufferedNumberField aria-label="Color scale maximum" width={90} placeholder="column max" value={look.max} onValue={(max) => write({ max })} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Levels</span>
        <BufferedNumberField aria-label="Color levels" width={56} placeholder="smooth" min={LEVELS_RANGE[0]} max={LEVELS_RANGE[1]} value={look.levels} onValue={(v) => write({ levels: v === undefined ? undefined : Math.round(v) })} />
      </div>
      <div style={row}>
        <EndColour label="Below the range" value={palette.under} onChange={(under) => setPalette({ under })} />
        <EndColour label="Above the range" value={palette.over} onChange={(over) => setPalette({ over })} />
        <EndColour label="Missing values" value={palette.bad} onChange={(bad) => setPalette({ bad })} />
      </div>
      <div style={row} title={diverging ? undefined : "A centre applies to a diverging palette (RdBu, Coolwarm, PiYG)"}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Centre value</span>
        <BufferedNumberField aria-label="Color scale centre" width={90} placeholder="middle of range" disabled={!diverging} value={palette.centre} onValue={(centre) => setPalette({ centre })} />
      </div>
      <div style={row}>
        <Checkbox checked={bar.show !== false} onChange={(on) => write({ bar: { ...bar, show: on ? undefined : false } as ColorScaleLook["bar"] })}>Show the color key</Checkbox>
        <input className="qz-input" aria-label="Color key title" placeholder="column name" disabled={bar.show === false} value={bar.title ?? ""} style={{ width: 150 }} onChange={(e) => write({ bar: { ...bar, title: e.target.value || undefined } })} />
      </div>
    </fieldset>
  );
}
