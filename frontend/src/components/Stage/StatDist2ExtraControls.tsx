// The opt-in controls of the Stat Stage's marginal and ridgeline plots (`lib/statDist2Extra`): the marginal
// histogram strips' bin width (and start) per axis, and the ridgeline's per-ridge colours, legend and x axis
// title. Each is off until set, and the draw, the export and the saved file carry nothing for a default.
// Split out of `StatDist2Controls.tsx` so that file stays small.

import { useEffect, useState, type ReactNode } from "react";

import { COLORMAPS, colormap, type ColormapName, type RGB } from "../../lib/colormap";
import { BOX_QUANTILES, type BoxQuantile } from "../../lib/boxRule";
import { MAX_RIDGE_COLORS, ridgeColorOf, type BinSpec } from "../../lib/statDist2Extra";
import { belowStart, belowStartText } from "../../lib/statMarginalBelow";
import { axisLimitRefusal, binStartRefusal, binWidthRefusal, ridgeAlphaRefusal, ridgeCutRefusal } from "../../lib/statOptionRules";
import StatOptionField from "./StatOptionField";
import { Checkbox } from "../primitives/Checkbox";
import { Select } from "../primitives";
import { paletteWire } from "./statExportWire";
import type { StatStageState } from "./useStatStageTypes";

const rgbHex = (c: RGB): string => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

function Picker({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <label title={title} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

/** One axis's bin width and start: a start without a width is not a bin spec, so it is disabled until a width is set. */
function AxisBins({ axis, spec, below, onChange }: { axis: "x" | "y"; spec: BinSpec | undefined; below: number; onChange: (s: BinSpec | undefined) => void }) {
  return (
    <>
      <Picker label={`${axis} bin width`} title={`Bins of one fixed width on ${axis}, instead of the bin rule (blank: the rule)`}>
        <StatOptionField
          value={spec?.width} refusal={binWidthRefusal} label={`${axis} bin width`}
          onValue={(w) => onChange(w == null ? undefined : { ...spec, width: w })}
        />
      </Picker>
      <Picker label={`${axis} start`} title={`The left edge of the first ${axis} bin (blank: the smallest value)`}>
        <StatOptionField
          value={spec?.start} refusal={binStartRefusal} disabled={!spec} label={`${axis} bin start`}
          onValue={(s) => spec && onChange({ width: spec.width, ...(s != null ? { start: s } : {}) })}
        />
      </Picker>
      {below > 0 && <span role="note" data-testid={`${axis}-below-start`} style={{ fontSize: 10 }}>{belowStartText(axis, below)}</span>}
    </>
  );
}

/** The marginal plot's bin width per axis (histogram strips only; the bin rule stays the default). */
export function MarginalBinControls({ st, axes = { x: true, y: true } }: { st: StatStageState; axes?: { x: boolean; y: boolean } }) {
  const e = st.dist2.extra;
  const wire = st.draw?.mode === "marginal" ? st.draw.wire : null; // the settled draw's own count, the status line's too
  return (
    <>
      {axes.x && <AxisBins axis="x" spec={e.binX} below={wire && e.binX ? belowStart(wire, "x") : 0} onChange={(binX) => st.setDist2Extra({ binX })} />}
      {axes.y && <AxisBins axis="y" spec={e.binY} below={wire && e.binY ? belowStart(wire, "y") : 0} onChange={(binY) => st.setDist2Extra({ binY })} />}
    </>
  );
}

const QUARTILE_LABELS: Record<BoxQuantile, string> = {
  linear: "linear (default)", avg: "Origin's (averaged ranks)", nearest: "nearest rank", edf: "empirical distribution", weibull: "weighted (n+1)p", np: "weighted np",
};

/** The marginal box strips' quartile rule (the Stat box plot's own choices); linear stays the default, Origin's is `avg` (F-603). */
export function MarginalBoxControls({ st }: { st: StatStageState }) {
  return (
    <Picker label="quartiles" title="How the box strips' quartiles are placed (Origin averages two ranks, the default here is linear).">
      <Select
        aria-label="marginal box quartile rule"
        options={BOX_QUANTILES.map((q) => ({ value: q, label: QUARTILE_LABELS[q] }))}
        value={st.dist2.extra.boxQuantile ?? "linear"}
        onChange={(e) => st.setDist2Extra({ boxQuantile: e.target.value === "linear" ? undefined : (e.target.value as BoxQuantile) })}
      />
    </Picker>
  );
}

/** The palette entries the current ridgeline draw uses (one per level), named by a ridge that paints with it. */
function ridgeEntries(st: StatStageState): string[] {
  const draws = st.draw?.mode === "ridgeline" ? [st.draw] : (st.drawFacets ?? []).map((f) => f.draw);
  const names: string[] = [];
  for (const d of draws) {
    if (d?.mode !== "ridgeline") continue;
    d.labels.forEach((label, k) => {
      const i = d.colorLevels?.[k] ?? k;
      if (i < MAX_RIDGE_COLORS && names[i] === undefined) names[i] = label;
    });
  }
  return Array.from({ length: names.length }, (_, i) => names[i] ?? `ridge ${i + 1}`);
}

/** A title field (the x axis title by default): a draft committed on Enter or blur (one undo step), blank = the default label. */
export function TitleField({ value, onCommit, label = "x axis title" }: { value: string; onCommit: (t: string | undefined) => void; label?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft.trim() ? draft : undefined);
  return (
    <input
      type="text" value={draft} aria-label={label} placeholder="(default)" maxLength={200} style={{ width: 96, fontSize: 11 }}
      onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

/** The ridgeline's value-axis limits (either end may be blank: its own range), how far a density extends past its data,
 *  the fill opacity and an outline over the fill. Blank is today's figure for every one. */
function RidgeLookControls({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  const set = (patch: Parameters<StatStageState["setDist2Extra"]>[0]) => st.setDist2Extra(patch);
  const lowerThan = (max: number | undefined) => (n: number) => axisLimitRefusal(n) ?? (max !== undefined && n >= max ? "the minimum must be below the maximum" : null);
  const higherThan = (min: number | undefined) => (n: number) => axisLimitRefusal(n) ?? (min !== undefined && n <= min ? "the maximum must be above the minimum" : null);
  return (
    <>
      <Picker label="min" title="The lowest value drawn on the value axis (blank: the data's own range)">
        <StatOptionField value={e.ridgeMin} refusal={lowerThan(e.ridgeMax)} label="ridgeline minimum" onValue={(ridgeMin) => set({ ridgeMin })} />
      </Picker>
      <Picker label="max" title="The highest value drawn on the value axis (blank: the data's own range)">
        <StatOptionField value={e.ridgeMax} refusal={higherThan(e.ridgeMin)} label="ridgeline maximum" onValue={(ridgeMax) => set({ ridgeMax })} />
      </Picker>
      <Picker label="extend" title="How many bandwidths each density runs past its smallest and largest value, which moves where it ends and never its height (blank: 2)">
        <StatOptionField value={e.ridgeCut} refusal={ridgeCutRefusal} label="ridgeline extension" width={44} onValue={(ridgeCut) => set({ ridgeCut })} />
      </Picker>
      <Picker label="opacity" title="The fill opacity, above 0 and at most 1 (blank: 0.7)">
        <StatOptionField value={e.ridgeAlpha} refusal={ridgeAlphaRefusal} label="ridgeline opacity" width={44} onValue={(ridgeAlpha) => set({ ridgeAlpha })} />
      </Picker>
      <Checkbox checked={!!e.ridgeOutline} onChange={(v) => set({ ridgeOutline: v || undefined })} title="A black outline round each ridge, over its fill">
        outline
      </Checkbox>
    </>
  );
}

/** The ridgeline's per-ridge colours, legend and x axis title (all opt-in; the palette and "value" stay the defaults). */
export function RidgeStyleControls({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  const entries = ridgeEntries(st);
  const palette = paletteWire().palette;
  const setColor = (i: number, hex: string | null) => {
    const next = Array.from({ length: Math.max(e.ridgeColors?.length ?? 0, i + 1) }, (_, k) => e.ridgeColors?.[k] ?? null);
    next[i] = hex;
    st.setDist2Extra({ ridgeColors: next.some(Boolean) ? next : undefined });
  };
  return (
    <>
      <Picker label="x title" title="The ridgeline's x axis title (blank: the value column's name)">
        <TitleField value={e.ridgeTitle ?? ""} onCommit={(ridgeTitle) => st.setDist2Extra({ ridgeTitle })} />
      </Picker>
      <Checkbox checked={!!e.ridgeLegend} onChange={(v) => st.setDist2Extra({ ridgeLegend: v || undefined })} title="A legend of the ridges, shown while the graph's legend setting is on">
        legend
      </Checkbox>
      <RidgeLookControls st={st} />
      <Picker label="fill from map" title="Colour the ridges by sampling a colour map from the first to the last (at most 8 ridges take a colour); the colours stay editable one by one">
        <Select
          aria-label="Ridge colours from a colour map" value=""
          options={[{ value: "", label: "map…" }, { value: "palette", label: "(palette)" }, ...Object.keys(COLORMAPS).map((name) => ({ value: name, label: name }))]}
          onChange={(ev) => {
            const v = ev.target.value;
            if (v === "palette") return st.setDist2Extra({ ridgeColors: undefined });
            if (!(v in COLORMAPS)) return;
            const n = Math.min(entries.length, MAX_RIDGE_COLORS);
            st.setDist2Extra({ ridgeColors: Array.from({ length: n }, (_, i) => rgbHex(colormap(v as ColormapName, n === 1 ? 0.5 : i / (n - 1)))) });
          }}
        />
      </Picker>
      {entries.map((name, i) => {
        const custom = e.ridgeColors?.[i] ?? null;
        return (
          <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11 }}>
            <input
              type="color" aria-label={`${name} colour`} title={`${name}${custom ? "" : " (palette colour)"}`}
              value={ridgeColorOf(e.ridgeColors, i, (k) => palette?.[k] ?? "#8b5cf6")}
              onChange={(ev) => setColor(i, ev.target.value)}
            />
            {custom && (
              <button type="button" aria-label={`${name} colour: back to the palette`} title="Back to the palette colour" onClick={() => setColor(i, null)} style={{ fontSize: 10 }}>
                <span className="qzk-auto-chip">Auto</span>
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}
