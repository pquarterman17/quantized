// The Stat histogram's opt-in controls (item 53: S42, S44, S45): fixed bins (a width or a number of bins, begin, end and
// the closed side, with the rule's own values as placeholders), the bar height, and a cumulative-percent line on a right
// axis. Every one is blank / "default" until set, and then nothing is saved (`lib/statHistOpts`). The refusals show beside
// the field, as the marginal's bin width does. Mounted in `StatDistControls`.

import type { ReactNode } from "react";

import { cumulativeRefusal, HEIGHT_TITLES, HIST_HEIGHTS, type HistFixed, type HistHeight } from "../../lib/statHistOpts";
import { beginRefusal, countRefusal, endRefusal, widthRefusal } from "../../lib/statOptionRules";
import { Select } from "../primitives";
import { Checkbox } from "../primitives/Checkbox";
import StatOptionField from "./StatOptionField";
import type { StatStageState } from "./useStatStageTypes";

function Picker({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <label title={title} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

const short = (n: number) => String(Number(n.toPrecision(5)));

export default function StatHistOptControls({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  const f = e.histFixed;
  const d = st.draw?.mode === "histogram" ? st.draw : null;
  const edges = d?.edges ?? [];
  const first = edges.length > 1 ? edges[0] : undefined;
  const last = edges.length > 1 ? edges[edges.length - 1] : undefined;
  const set = (next: HistFixed | undefined) => st.setDist2Extra({ histFixed: next });
  // A size set to blank drops the whole spec (begin, end and the side mean nothing without one).
  const size = (key: "width" | "count") => (v: number | undefined) =>
    set(v === undefined ? undefined : { ...(f?.begin !== undefined ? { begin: f.begin } : {}), ...(f?.end !== undefined ? { end: f.end } : {}), ...(f?.closed ? { closed: f.closed } : {}), [key]: v });
  const edge = (key: "begin" | "end") => (v: number | undefined) => f && set({ ...f, [key]: v });
  const stacked = st.dist2.histStack && (st.histCols.length > 0 || (st.dist2.histSplit && st.groupCol != null));
  const sideBySide = st.dist2.histSide && !stacked && (st.histCols.length > 0 || (st.dist2.histSplit && st.groupCol != null));
  const noCum = cumulativeRefusal(!!stacked, !!d?.yBreaks, !!sideBySide) ?? (st.facetCol != null ? "a faceted histogram has no cumulative line" : null);
  return (
    <>
      <Picker label="bin width" title="Bins of one fixed width instead of the bin rule (blank: the rule)">
        <StatOptionField
          value={f?.width} disabled={f?.count !== undefined} label="histogram bin width" placeholder={d && f?.width === undefined && first !== undefined ? short(edges[1] - edges[0]) : undefined}
          refusal={(w) => widthRefusal(w, f?.begin ?? first, f?.end ?? last)} onValue={size("width")}
        />
      </Picker>
      <Picker label="or bins" title="A number of equal bins instead of a width (blank: the rule)">
        <StatOptionField
          value={f?.count} disabled={f?.width !== undefined} label="histogram number of bins" width={44} placeholder={d && f?.count === undefined && first !== undefined ? String(edges.length - 1) : undefined}
          refusal={countRefusal} onValue={size("count")}
        />
      </Picker>
      <Picker label="begin" title="The left edge of the first bin (blank: the smallest value); values outside begin and end are left out and counted under the graph">
        <StatOptionField
          value={f?.begin} disabled={!f} label="histogram bin begin" placeholder={first === undefined ? undefined : short(first)}
          refusal={(n) => beginRefusal(n, f?.end)} onValue={edge("begin")}
        />
      </Picker>
      <Picker label="end" title="Where the last bin ends (blank: the largest value)">
        <StatOptionField
          value={f?.end} disabled={!f} label="histogram bin end" placeholder={last === undefined ? undefined : short(last)}
          refusal={(n) => endRefusal(n, f?.begin)} onValue={edge("end")}
        />
      </Picker>
      <Picker label="closed" title="Which side of a bin owns a value on its edge">
        <Select
          options={[{ value: "left", label: "left [a, b)" }, { value: "right", label: "right (a, b]" }]} disabled={!f} aria-label="histogram closed side"
          value={f?.closed ?? "left"} onChange={(ev) => f && set({ ...f, closed: ev.target.value === "right" ? "right" : undefined })}
        />
      </Picker>
      <Picker label="height" title="What a bar's height is (default: a count, or a density while a fit is drawn), with the values inside the bins as 100 %">
        <Select
          options={[{ value: "default", label: "default" }, ...HIST_HEIGHTS.map((h) => ({ value: h, label: HEIGHT_TITLES[h] }))]} aria-label="histogram height"
          value={e.histHeight ?? "default"} onChange={(ev) => st.setDist2Extra({ histHeight: ev.target.value === "default" ? undefined : (ev.target.value as HistHeight) })}
        />
      </Picker>
      <Checkbox
        checked={!!e.histCum && !noCum} disabled={!!noCum} onChange={(v) => st.setDist2Extra({ histCum: v ? true : undefined })}
        title={noCum ?? "A line of the cumulative percent, 0 to 100, with a point at each bin end, on a right axis"}
      >
        cumulative %
      </Checkbox>
    </>
  );
}
