// The Colour bar tab of the map popup: show or hide, side, length and width, title, tick step, number format and digits,
// and text size / bold / italic. Fields that cannot apply (a log colour scale labels its decades; a 3-D view has its own
// bar) are disabled with the reason beside them, never left enabled and ignored.

import { BAR_DEFAULTS, BAR_DIGITS_MAX, BAR_LENGTH_RANGE, BAR_SIDES, BAR_WIDTH_RANGE, type MapBarLook } from "../../../lib/mapLook";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Checkbox } from "../../primitives/Checkbox";
import FontFields from "./FontFields";
import type { ColourDraft } from "./mapColourDraft";

interface Props {
  draft: ColourDraft;
  patch: (p: Partial<ColourDraft>) => void;
  logZ: boolean;
  on3d: boolean;
  /** The title the map shows when none is typed (the imported page's, else the channel). */
  titleHint?: string;
}

const row = { margin: 0, display: "flex", alignItems: "center", gap: 8 } as const;

export default function MapBarTab({ draft, patch, logZ, on3d, titleHint }: Props) {
  const bar = draft.bar;
  const set = (p: Partial<MapBarLook>) => patch({ bar: { ...bar, ...p } });
  const unset = <K extends keyof MapBarLook>(k: K) => { const { [k]: _gone, ...rest } = bar; patch({ bar: rest }); };
  const hidden = bar.show === false;
  const off = on3d || hidden;
  const logWhy = logZ ? "A log colour scale labels its decades." : undefined;
  const num = (k: "width" | "length" | "step" | "digits", v: number | undefined) => (v === undefined ? unset(k) : set({ [k]: v }));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {on3d && <div className="qzk-helptext" role="note">The 3-D view draws its own colour bar; these settings apply to the 2-D map.</div>}
      <Checkbox checked={!hidden} disabled={on3d} onChange={(show) => (show ? unset("show") : set({ show: false }))}>Show colour bar</Checkbox>
      <label className="qzk-field-lbl" style={row}>Side
        <select className="qz-select" aria-label="Colour bar side" disabled={off} value={bar.side ?? BAR_DEFAULTS.side} onChange={(e) => (e.target.value === "right" ? unset("side") : set({ side: e.target.value as MapBarLook["side"] }))}>
          {BAR_SIDES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
      </label>
      <label className="qzk-field-lbl" style={row}>Length (%)
        <BufferedNumberField aria-label="Colour bar length (%)" width={64} required disabled={off} min={BAR_LENGTH_RANGE[0]} max={BAR_LENGTH_RANGE[1]} value={bar.length ?? BAR_DEFAULTS.length} onValue={(v) => num("length", v)} />
      </label>
      <label className="qzk-field-lbl" style={row} title="Thickness as a percentage of the bar's length">Width (% of length)
        <BufferedNumberField aria-label="Colour bar width (%)" width={64} required disabled={off} min={BAR_WIDTH_RANGE[0]} max={BAR_WIDTH_RANGE[1]} value={bar.width ?? BAR_DEFAULTS.width} onValue={(v) => num("width", v)} />
      </label>
      <label className="qzk-field-lbl" style={row}>Title
        <input type="text" className="qz-input" aria-label="Colour bar title" disabled={off} style={{ flex: 1 }} placeholder={titleHint || "channel label and unit"} value={bar.title ?? ""} onChange={(e) => (e.target.value ? set({ title: e.target.value }) : unset("title"))} />
      </label>
      <label className="qzk-field-lbl" style={row} title={logWhy}>Tick step
        <BufferedNumberField aria-label="Colour bar tick step" width={80} disabled={off || logZ} min={Number.MIN_VALUE} value={bar.step} onValue={(v) => num("step", v)} placeholder="automatic" />
      </label>
      <label className="qzk-field-lbl" style={row} title={logWhy}>Number format
        <select className="qz-select" aria-label="Colour bar number format" disabled={off || logZ} value={bar.format ?? "auto"} onChange={(e) => (e.target.value === "auto" ? unset("format") : set({ format: e.target.value as MapBarLook["format"] }))}>
          <option value="auto">Automatic</option>
          <option value="general">General (significant digits)</option>
          <option value="fixed">Fixed (decimals)</option>
          <option value="scientific">Scientific</option>
        </select>
        <BufferedNumberField aria-label="Colour bar digits" width={48} disabled={off || logZ || bar.format === undefined} min={0} max={BAR_DIGITS_MAX} value={bar.digits} onValue={(v) => num("digits", v === undefined ? undefined : Math.round(v))} placeholder="3" />
      </label>
      {logWhy && <div className="qzk-helptext">{logWhy} Step, format and digits apply to a linear scale.</div>}
      {off ? null : <FontFields name="Colour bar text" font={{ size: bar.size, bold: bar.bold, italic: bar.italic }} onChange={(f) => {
        const next = { ...bar, ...f };
        if (!next.bold) delete next.bold;
        if (!next.italic) delete next.italic;
        if (next.size === undefined) delete next.size;
        patch({ bar: next });
      }} />}
    </div>
  );
}
