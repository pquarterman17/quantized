// Origin's colour-list / colormap increment for the focused graph (origin gap
// audit 4 G1, and wave 53's lists): the colours, dashes and symbols the curves take in turn (add, remove, move, "save as my
// list", reset) and this graph's own "vary dash and marker" switch, beside the gradient: spread a continuous colormap over the graph's N curves, from the
// first to the last, optionally reversed or ordered by the number in each
// curve's legend (a temperature, a field). Apply writes and keeps the popup
// open, OK applies and closes, Cancel closes and keeps what was applied; the
// popup session is ONE undo step (`setSeriesRamp`, useApplySession); the ramp is a per-graph setting, so it is saved with the
// window and carried by graph templates. The preview resolves the SAME
// function the canvas and the export draw with (`seriesRampImpl`). Mounted in
// the lazy `FigureDialogs` host, which owns the modal frame and focus.

import { useMemo, useState } from "react";

import { effectiveChannels } from "../../../lib/plotdata";
import { isHtml } from "../../../lib/ownDocument";
import { loadMyLists, saveMyLists } from "../../../lib/myCurveLists";
import { RAMP_MAPS, type RampMap, type SeriesRamp } from "../../../lib/seriesRamp";
import { sanitizeSeriesRamp } from "../../../lib/seriesRampRead";
import { cleanLists, rampApplies, rampColor, rampSeriesStyles, valueRanks } from "../../../lib/seriesRampImpl";
import { resolveToHex } from "../../../lib/color";
import { documentPinsSeriesStyles, SERIES_VARS, seriesColor } from "../../../lib/seriesStyleCycle";
import { NumberField } from "../../primitives/NumberField";
import CurveListsEditor from "./CurveListsEditor";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { Checkbox } from "../../primitives/Checkbox";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { Select } from "../../primitives";
import ApplyButtons from "./ApplyButtons";
import { useApplySession } from "../../../lib/useApplySession";
import { Button } from "../../primitives/ButtonSelect";

const LABELS: Record<RampMap, string> = {
  viridis: "Viridis", plasma: "Plasma", magma: "Magma", cividis: "Cividis (CVD-safe)", coolwarm: "Cool–warm (diverging)", turbo: "Turbo (rainbow)",
};
const MAP_OPTS = RAMP_MAPS.map((value) => ({ value, label: LABELS[value] }));
type Order = "index" | "value";
type ColourMode = "gradient" | "list";
const MODE_OPTS: { value: ColourMode; label: string; ariaLabel: string }[] = [
  { value: "gradient", label: "Gradient", ariaLabel: "Colours from a gradient" },
  { value: "list", label: "List", ariaLabel: "Colours from a list" },
];
const VARY_OPTS = [{ value: "pref", label: "As the preference" }, { value: "on", label: "On for this graph" }, { value: "off", label: "Off for this graph" }];
const EMPTY = { colors: "Empty: the curves take the palette's colours.", dashes: "Empty: the curves take their dash from the vary switch below.", symbols: "Empty: the curves take their symbol from the vary switch below." };
/** The palette's colours as `#rrggbb`, for a list that starts from them. */
const paletteHex = (): string[] => SERIES_VARS.map((_, i) => resolveToHex(seriesColor(i)) ?? "#808080");
const ORDER_OPTS: { value: Order; label: string; ariaLabel: string }[] = [
  { value: "index", label: "Plotted order", ariaLabel: "Order by plotted order" },
  { value: "value", label: "Number in legend", ariaLabel: "Order by the number in each legend label" },
];

export default function ColorGradientDialog({ onClose }: { onClose: () => void }) {
  const active = useActiveDataset();
  const stored = useApp((s) => s.seriesRamp);
  const setSeriesRamp = useApp((s) => s.setSeriesRamp);
  const view = useApp((s) => s); // read once per render; the dialog is modal
  const doc = view.plotWindows.find((w) => w.id === view.focusedWindowId)?.document;
  const [draft, setDraft] = useState<SeriesRamp>(() => stored ?? { map: "viridis" });
  const [saved, setSaved] = useState<boolean | null>(null);
  const mode: ColourMode = draft.map ? "gradient" : "list";
  const patch = (p: Partial<SeriesRamp>) => setDraft((d) => ({ ...d, ...p }));
  const setMode = (m: ColourMode) => setDraft((d) => {
    const { map: _m, reverse: _r, order: _o, ...rest } = d;
    return m === "gradient" ? { ...rest, map: "viridis", colors: undefined } : { ...rest, colors: d.colors ?? loadMyLists()?.colors ?? paletteHex() };
  });
  const vary = draft.vary === undefined ? "pref" : draft.vary === false ? "off" : "on";

  const channels = useMemo(
    () => (active ? [...new Set(effectiveChannels(active.data, view.yKeys, view.xKey, active.channelRoles, view.seriesOrder))] : []),
    [active, view.yKeys, view.xKey, view.seriesOrder],
  );
  const label = (ch: number) => view.seriesLabels[ch] ?? active?.data.labels[ch] ?? `Series ${ch + 1}`;
  const byValue = draft.order === "value" && channels.length > 1 && valueRanks(channels.map(label)) !== null;
  const colors = rampSeriesStyles(view.seriesStyles, channels, draft, label);
  const drawn = (ch: number) => colors[ch] ?? {};
  const kept = channels.filter((ch) => view.seriesStyles[ch]?.color).length;
  const refused = !rampApplies({ ...view, seriesRamp: draft }, documentPinsSeriesStyles(doc), !!doc?.bindings?.encoding);
  const strip = Array.from({ length: 24 }, (_, k) => rampColor({ ...draft, map: draft.map ?? "viridis" }, k, 24));

  const inSession = useApplySession("color gradient");
  /** Write the ramp (an unchanged one writes nothing, so it records no step). */
  const write = (ramp: SeriesRamp | null) => {
    const l = ramp && cleanLists(ramp); // an entry that is not valid, an empty list and a switch left to the preference are no setting
    const next = ramp && sanitizeSeriesRamp({ ...ramp, colors: l?.colors, dashes: l?.dashes, symbols: l?.symbols });
    if (JSON.stringify(next) !== JSON.stringify(stored ?? null)) inSession(() => setSeriesRamp(next));
  };
  const apply = (ramp: SeriesRamp | null) => {
    write(ramp);
    onClose();
  };

  // UX8-I: Enter on a checkbox (Reverse) APPLIES. A <select> is excluded: its
  // native list may be open and Enter commits the highlighted option. A button
  // keeps its own Enter (Cancel, Remove, a segment), so it never applies
  // behind the user's back.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !active) return;
    const el = e.target as HTMLElement;
    if (!isHtml(el, "input") || el.type !== "checkbox") return;
    e.preventDefault();
    apply(draft);
  };

  return (
    <div onKeyDown={onKeyDown} style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 360 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Colours</span>
        <SegmentedControl<ColourMode> options={MODE_OPTS} aria-label="Colour source" value={mode} onChange={setMode} />
      </div>
      {mode === "gradient" && <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Select
          options={MAP_OPTS}
          aria-label="Colormap"
          value={draft.map}
          onChange={(e) => setDraft((d) => ({ ...d, map: e.target.value as RampMap }))}
        />
        <Checkbox checked={draft.reverse ?? false} onChange={(c) => setDraft((d) => ({ ...d, reverse: c || undefined }))}>
          Reverse
        </Checkbox>
      </div>
      <div aria-hidden="true" style={{ display: "flex", height: 12, borderRadius: 3, overflow: "hidden", border: "1px solid var(--border)" }}>
        {strip.map((c, k) => <span key={k} style={{ flex: 1, background: c }} />)}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Order</span>
        <SegmentedControl<Order>
          options={ORDER_OPTS}
          aria-label="Gradient order"
          value={draft.order ?? "index"}
          onChange={(v) => setDraft((d) => ({ ...d, order: v === "value" ? "value" : undefined }))}
        />
      </div>
      {draft.order === "value" && !byValue && (
        <div className="qzk-helptext" role="status">Not every legend label has a distinct number; the plotted order is used.</div>
      )}
      </>}
      <CurveListsEditor draft={draft} onChange={patch} empty={EMPTY} gradient={mode === "gradient"} />
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <Button type="button" title="Keep these lists for new graphs: they are offered by Use my list" onClick={() => setSaved(saveMyLists({ colors: draft.colors, dashes: draft.dashes, symbols: draft.symbols }))}>Save as my list</Button>
        <Button type="button" disabled={loadMyLists() === null} disabledReason={loadMyLists() === null && "You have no saved colour list yet."} onClick={() => patch({ ...loadMyLists(), ...(mode === "gradient" ? { colors: undefined } : {}) })}>Use my list</Button>
        <Button type="button" variant="ghost" title="Empty all three lists (the built-in cycle again)" onClick={() => patch({ colors: undefined, dashes: undefined, symbols: undefined })}>Reset lists</Button>
        {saved !== null && <span className="qzk-helptext" role="status">{saved ? "Saved as your list." : "Your list could not be saved here."}</span>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Vary dash and marker</span>
        <Select options={VARY_OPTS} aria-label="Vary dash and marker" value={vary} onChange={(e) => patch({ vary: e.target.value === "pref" ? undefined : e.target.value === "off" ? false : true })} />
        <NumberField aria-label="Subgroup size" width={56} placeholder="off" disabled={vary !== "on"} value={typeof draft.vary === "number" ? draft.vary : ""}
          onChange={(v) => { const n = Number(v); patch({ vary: v.trim() === "" ? true : Number.isInteger(n) && n >= 2 && n <= 64 ? n : draft.vary }); }} />
      </div>
      <ul aria-label="Curve colors" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 180, overflowY: "auto" }}>
        {channels.map((ch) => (
          <li key={ch} style={{ display: "flex", gap: 8, alignItems: "center", padding: "1px 0" }}>
            <span style={{ width: 14, height: 3, background: colors[ch]?.color?.startsWith("--") ? `var(${colors[ch]?.color})` : colors[ch]?.color }} />
            <span className="qzk-ds-meta">{label(ch)}{view.seriesStyles[ch]?.color ? " (own color)" : ""}{drawn(ch).line && drawn(ch).line !== "solid" ? `, ${drawn(ch).line}` : ""}{drawn(ch).markerKind ?? drawn(ch).markerShape ? `, ${drawn(ch).markerKind ?? drawn(ch).markerShape}` : ""}</span>
          </li>
        ))}
      </ul>
      {kept > 0 && <div className="qzk-helptext">Curves with their own color keep it; reset a curve's color to join the gradient.</div>}
      {refused && (
        <div className="qzk-helptext" role="status">
          This view (grouped, faceted, stacked, polar, statistics, encoded or with pinned publication styles) keeps its own colors; the gradient applies when it is a plain overlay.
        </div>
      )}
      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 4 }}>
        {stored && <Button type="button" variant="ghost" onClick={() => apply(null)}>Remove gradient</Button>}
        <ApplyButtons onOk={() => apply(draft)} onApply={() => write(draft)} onCancel={onClose} disabledReason={!active && "Select a dataset first."} />
      </div>
    </div>
  );
}
