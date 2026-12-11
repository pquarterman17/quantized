// The Stat Stage toolbar's marginal-plot and ridgeline controls (plan item 20).
// Marginal: Y is the stage's value column, X the first "extra column" (else the
// dataset's X column); what the strips draw; the bin rule for histogram strips; and the
// opt-in encodings: split the strips by a group, colour the points by a column, size them
// by a column. Ridgeline: the row overlap (any number), the KDE bandwidth (a rule or a free
// factor), the per-ridge scale and the facet picker (the group-by pickers are the categorical
// modes'). Split out of `StatStage.tsx` (400-line ceiling).

import type { ReactNode } from "react";

import { statLevelColumn } from "../../lib/glyphs";
import { MARGINAL_KINDS } from "../../lib/plotviewSanitize";
import { rightStripKind } from "../../lib/statDist2Extra";
import type { MarginalKind } from "../../lib/statMarginal";
import { Select } from "../primitives";
import BufferedNumberField from "../primitives/BufferedNumberField";
import { Checkbox } from "../primitives/Checkbox";
import { SegmentedControl } from "../primitives/SegmentedControl";
import { binRuleScope } from "./statBinRule";
import { marginalXCol } from "./statDist2Draw";
import { MarginalBinControls, MarginalBoxControls, RidgeStyleControls } from "./StatDist2ExtraControls";
import BandwidthPicker from "./StatBandwidth";
import StatFacetPicker from "./StatFacetPicker";
import { BIN_RULES } from "./useStatStage";
import type { StatStageState } from "./useStatStageTypes";

function Picker({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <label title={title} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

const KINDS = MARGINAL_KINDS.map((k) => ({ value: k, label: k }));
const NONE = { value: "none", label: "(none)" };
const SAME = { value: "same", label: "same as top" };
const RIGHT_KINDS = [SAME, ...KINDS];

function RidgelineControls({ st }: { st: StatStageState }) {
  const d = st.dist2;
  return (
    <>
      <Picker label="overlap">
        <BufferedNumberField
          value={d.ridgeOverlap} required min={0.05} max={5} width={56}
          onValue={(v) => v != null && st.setDist2({ ridgeOverlap: v })}
        />
      </Picker>
      <BandwidthPicker value={d.ridgeBw} onChange={(ridgeBw) => st.setDist2({ ridgeBw })} />
      <Checkbox checked={d.ridgeEach} onChange={(v) => st.setDist2({ ridgeEach: v })} title="Scale every ridge to its own peak, instead of one density scale for all">
        each to its peak
      </Checkbox>
      <RidgeStyleControls st={st} />
      <StatFacetPicker st={st} />
      <Checkbox
        checked={d.ridgeShared && !d.ridgeEach && st.facetCol != null}
        disabled={d.ridgeEach || st.facetCol == null}
        onChange={(v) => st.setDist2({ ridgeShared: v })}
        title={
          st.facetCol == null ? "Needs a facet column: one density scale across the panels"
            : d.ridgeEach ? "Not with 'each to its peak': every ridge has its own scale there"
              : "Draw every panel on the tallest density of all of them"
        }
      >
        shared scale
      </Checkbox>
    </>
  );
}

export default function StatDist2Controls({ st }: { st: StatStageState }) {
  if (st.mode === "ridgeline") return <RidgelineControls st={st} />;
  if (st.mode !== "marginal") return null;
  const channels = st.columns.map((c) => ({ value: String(c.index), label: c.label }));
  const xCol = marginalXCol(st.histCols, st.columns.length);
  const d = st.dist2;
  const right = rightStripKind(d.marginal, d.extra);
  const hist = { x: d.marginal === "histogram", y: right === "histogram" };
  // the bin controls and the rule only concern an axis whose strip IS a histogram
  const rule = binRuleScope({ binX: hist.x ? d.extra.binX : undefined, binY: hist.y ? d.extra.binY : undefined });
  const split = d.marginalSplit && st.groupCol != null;
  // a column read as levels (one colour / size each) is marked; the rest are a magnitude on a gradient
  const numeric = [NONE, ...channels.map((c) => (st.levelCols?.includes(Number(c.value)) ? { ...c, label: `${c.label} ${statLevelColumn}` } : c))];
  const pickNumeric = (key: "marginalColor" | "marginalSize") => (e: { target: { value: string } }) =>
    st.setDist2({ [key]: e.target.value === "none" ? undefined : Number(e.target.value) });
  return (
    <>
      <Picker label="y">
        <Select options={channels} value={String(st.valueCol)} onChange={(e) => st.setValueCol(Number(e.target.value))} />
      </Picker>
      <Picker label="x">
        <Select
          options={[{ value: "-1", label: "(x column)" }, ...channels.filter((c) => c.value !== String(st.valueCol))]}
          value={String(xCol)}
          onChange={(e) => st.setHistCols(e.target.value === "-1" ? [] : [Number(e.target.value)])}
        />
      </Picker>
      <Picker label="margins" title="The top strip's kind, and the right strip's too unless it is set below">
        <SegmentedControl options={KINDS} value={d.marginal} onChange={(k) => st.setDist2({ marginal: k })} />
      </Picker>
      <Picker label="right" title="The right strip's own kind (Origin lets the two strips differ); the default follows the top strip">
        <Select
          aria-label="right margin kind" options={RIGHT_KINDS} value={d.extra.kindRight ?? "same"}
          onChange={(e) => st.setDist2Extra({ kindRight: e.target.value === "same" ? undefined : (e.target.value as MarginalKind) })}
        />
      </Picker>
      {(hist.x || hist.y) && (
        <Picker label={rule.label} title={rule.title}>
          <Select options={BIN_RULES.map((b) => ({ value: b, label: b }))} value={st.bins} disabled={rule.disabled} onChange={(e) => st.setBins(e.target.value)} />
        </Picker>
      )}
      {(hist.x || hist.y) && <MarginalBinControls st={st} axes={{ x: hist.x, y: hist.y }} />}
      {(d.marginal === "box" || right === "box") && <MarginalBoxControls st={st} />}
      <Picker label="split by">
        <Select
          options={[NONE, ...st.categoricalCols.map((c) => ({ value: String(c.index), label: c.label }))]}
          value={split ? String(st.groupCol) : "none"}
          onChange={(e) => {
            const none = e.target.value === "none";
            if (!none) st.setGroupCol(Number(e.target.value));
            st.setDist2({ marginalSplit: !none });
          }}
        />
      </Picker>
      <StatFacetPicker st={st} />
      <Picker label="color">
        <Select options={numeric} value={d.marginalColor == null ? "none" : String(d.marginalColor)} onChange={pickNumeric("marginalColor")} />
      </Picker>
      <Picker label="size">
        <Select options={numeric} value={d.marginalSize == null ? "none" : String(d.marginalSize)} onChange={pickNumeric("marginalSize")} />
      </Picker>
    </>
  );
}
