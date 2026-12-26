// The Colours tab of the map popup: palette, reverse, the user's own colour stops (a list that can also be pasted or copied
// as text), colours under the range, over it and for missing cells, and the centre of a diverging palette.

import { useState } from "react";

import { type CmapSpec, COLORMAPS, type ColormapName, type RGB, sampleColormap } from "../../../lib/colormap";
import { expandStops, hexOf, PALETTE_CHOICES, resolveCmap, type PaletteStop } from "../../../lib/mapLook";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Checkbox } from "../../primitives/Checkbox";
import { canCentre, CHOICE_CUSTOM, CHOICE_PAGE, parseStopsText, seedStops, stopsText, type ColourDraft } from "./mapColourDraft";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";

interface Props {
  draft: ColourDraft;
  patch: (p: Partial<ColourDraft>) => void;
  colormap: ColormapName;
  pageStops: readonly RGB[] | null;
  /** A 3-D view paints with the palette only: colours beyond the range, missing cells and the centre are off. */
  on3d?: boolean;
}

/** The ramp the draft would paint with, for the preview strip and for seeding the user's own list. */
function draftRamp(d: ColourDraft, colormap: ColormapName, pageStops: readonly RGB[] | null): CmapSpec {
  if (d.choice === CHOICE_CUSTOM && d.stops.length >= 2) return resolveCmap(colormap, null, { stops: d.stops, reverse: d.reverse });
  const legacy = d.choice in COLORMAPS ? (d.choice as ColormapName) : colormap;
  return resolveCmap(d.choice === CHOICE_PAGE ? "viridis" : legacy, d.choice === CHOICE_PAGE ? pageStops : null, {
    ...(d.choice in COLORMAPS || d.choice === CHOICE_PAGE || d.choice === CHOICE_CUSTOM ? {} : { name: d.choice }),
    reverse: d.reverse,
  });
}

const gradient = (cmap: CmapSpec): string => {
  const stops = typeof cmap === "string" ? COLORMAPS[cmap] : cmap;
  return `linear-gradient(to right, ${Array.from({ length: 17 }, (_, i) => `rgb(${sampleColormap(stops, i / 16).join(",")})`).join(", ")})`;
};

function EndColour({ label, value, onChange, off }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; off?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <Checkbox checked={value !== undefined} disabled={off} onChange={(on) => onChange(on ? "#808080" : undefined)}>{label}</Checkbox>
      <input type="color" aria-label={`${label} colour`} disabled={off || value === undefined} value={value ?? "#808080"} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default function MapColoursTab({ draft, patch, colormap, pageStops, on3d }: Props) {
  const ramp = draftRamp(draft, colormap, pageStops);
  const [text, setText] = useState<string | null>(null);
  const choice = PALETTE_CHOICES.find((c) => c.key === draft.choice);
  const setStops = (stops: PaletteStop[]) => patch({ stops: [...stops].sort((a, b) => a.at - b.at) });
  const pick = (c: string) => {
    if (c === CHOICE_CUSTOM && draft.stops.length < 2) patch({ choice: c, stops: seedStops(draftRamp(draft, colormap, pageStops), pageStops && draft.choice === CHOICE_PAGE ? pageStops : null) });
    else patch({ choice: c });
    setText(null);
  };
  const centreOk = canCentre(draft.choice) && !on3d;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
        Palette
        <select className="qz-select" aria-label="Palette" value={draft.choice} onChange={(e) => pick(e.target.value)}>
          {pageStops && <option value={CHOICE_PAGE}>Imported page colours ({pageStops.length})</option>}
          <option value={CHOICE_CUSTOM}>Own colours</option>
          {PALETTE_CHOICES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </label>
      <div aria-label="Palette preview" style={{ height: 14, borderRadius: 3, border: "1px solid var(--border, #888)", background: gradient(ramp) }} />
      {choice?.warn && <div className="qzk-helptext" role="note">{choice.warn}</div>}
      {draft.choice === CHOICE_PAGE && <div className="qzk-helptext">The colour list the imported Origin page was saved with. Choose Own colours to edit it.</div>}
      <Checkbox checked={draft.reverse} onChange={(reverse) => patch({ reverse })}>Reversed</Checkbox>

      {draft.choice === CHOICE_CUSTOM && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <ul aria-label="Colour stops" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 150, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
            {draft.stops.map((s, i) => (
              <li key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <BufferedNumberField aria-label={`Stop ${i + 1} position (%)`} width={60} required min={0} max={100} value={Math.round(s.at * 10000) / 100} onValue={(v) => v !== undefined && setStops(draft.stops.map((x, k) => (k === i ? { ...x, at: v / 100 } : x)))} />
                <span className="qzk-ds-meta">%</span>
                <input type="color" aria-label={`Stop ${i + 1} colour`} value={s.color} onChange={(e) => setStops(draft.stops.map((x, k) => (k === i ? { ...x, color: e.target.value } : x)))} />
                <Button type="button" variant="ghost" aria-label={`Remove stop ${i + 1}`} disabled={draft.stops.length <= 2} title={draft.stops.length <= 2 ? "A palette needs at least two colours." : undefined} onClick={() => setStops(draft.stops.filter((_, k) => k !== i))}><Icon d={MINUS} /></Button>
              </li>
            ))}
          </ul>
          <div style={{ display: "flex", gap: 6 }}>
            <Button type="button" disabled={draft.stops.length >= 64} onClick={() => {
              const at = draft.stops.length >= 2 ? (draft.stops[draft.stops.length - 2].at + draft.stops[draft.stops.length - 1].at) / 2 : 0.5;
              const c = expandStops(draft.stops, 101)[Math.round(at * 100)];
              setStops([...draft.stops, { at, color: hexOf(c) }]);
            }}>Add colour</Button>
          </div>
          <label className="qzk-field-lbl" style={{ margin: 0 }}>Colours as text (position % and #rrggbb per line; paste a list to use it)
            <textarea className="qz-input" aria-label="Colours as text" rows={3} style={{ width: "100%", fontFamily: "var(--font-mono)" }} value={text ?? stopsText(draft.stops)}
              onChange={(e) => { setText(e.target.value); const p = parseStopsText(e.target.value); if (p) setStops(p); }} onBlur={() => setText(null)} />
          </label>
          {text !== null && parseStopsText(text) === null && <div className="qzk-helptext" role="alert">Two or more lines like "50 #ff8800" or "#ff8800" are needed.</div>}
        </div>
      )}

      <div className="qzk-field-lbl" style={{ margin: "4px 0 0" }}>Beyond the range</div>
      {on3d && <div className="qzk-helptext" role="note">A 3-D view paints with the palette only: colours beyond the range, for missing cells and a centre apply to the 2-D map.</div>}
      <EndColour label="Below the range" value={draft.under} off={on3d} onChange={(under) => patch({ under })} />
      <EndColour label="Above the range" value={draft.over} off={on3d} onChange={(over) => patch({ over })} />
      <EndColour label="Missing cells" value={draft.bad} off={on3d} onChange={(bad) => patch({ bad })} />
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }} title={centreOk ? undefined : "A centre applies to a diverging palette (RdBu, Coolwarm, PiYG) or your own colours."}>
        Centre value
        <BufferedNumberField aria-label="Centre value" width={170} disabled={!centreOk} value={draft.centre} onValue={(centre) => patch({ centre })} placeholder="middle of range" />
      </label>
      {!centreOk && !on3d && <div className="qzk-helptext">Centring needs a diverging palette (RdBu, Coolwarm, PiYG) or your own colours.</div>}
    </div>
  );
}
