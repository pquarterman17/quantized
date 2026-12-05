// The Connect and Curve tabs of the box-look popup (plan item 53, S19, S20). Connect: a line through the means, the medians, one percentile or
// the points of one row over the groups, in a colour, width and dash; it is the PLOT's (saved on the "all groups" look, like the gap) and on
// nested groups it joins the boxes inside a group only. Curve: a normal or kernel curve to the right of the box, per group.

import type { ReactNode } from "react";

import { CONNECT_DEFAULTS, CONNECT_WHAT, CURVE_DEFAULTS, CURVE_KINDS, type ConnectLook, type ConnectWhat, type CurveKind, type CurveLook } from "../../../lib/boxConnect";
import type { BoxLook } from "../../../lib/boxLook";
import type { SeriesStyle } from "../../../lib/seriesStyleTypes";
import SeriesDashControl from "../../Inspector/SeriesDashControl";
import { Select } from "../../primitives";
import { Num, rowStyle, Well } from "./StatBoxFields";
import type { TabProps } from "./StatBoxTabs";

const label = { margin: 0, minWidth: 92 } as const;
const WHAT_NAMES: Record<ConnectWhat | "none", string> = { none: "Nothing", mean: "Means", median: "Medians", percentile: "A percentile", points: "Points of one row" };
const CURVE_NAMES: Record<CurveKind | "none", string> = { none: "No curve", normal: "Normal curve", kernel: "Kernel curve" };

/** `obj` with `patch` laid over it; a key set to undefined is removed. */
function laid<T extends object>(obj: T, patch: Partial<T>): T {
  const out: Record<string, unknown> = { ...obj, ...patch };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as T;
}

export function ConnectTab({ connect, setConnect, scopeAll, groupColumn, hasSubgroups }: {
  connect: ConnectLook | undefined;
  setConnect: (c: ConnectLook | undefined) => void;
  scopeAll: boolean;
  /** A "group by" column is picked: its rows each belong to one group, so no row is shared by two boxes. */
  groupColumn: boolean;
  hasSubgroups: boolean;
}): ReactNode {
  const off = !scopeAll || !connect;
  const patch = (q: Partial<ConnectLook>): void => connect && setConnect(laid(connect, q));
  const line = { line: connect?.line, dash: connect?.dash } as SeriesStyle;
  return (
    <div style={{ marginTop: 8 }} title={scopeAll ? undefined : "The connect line belongs to the whole plot: choose \"All groups\" above."}>
      {!scopeAll && <div className="qzk-ds-meta">The connect line belongs to the whole plot: choose “All groups” above.</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Line through</span>
        <Select
          aria-label="Connect line through" disabled={!scopeAll} value={connect?.what ?? "none"}
          options={(["none", ...CONNECT_WHAT] as const).filter((v) => v !== "points" || !groupColumn || connect?.what === "points").map((v) => ({ value: v, label: WHAT_NAMES[v] }))}
          onChange={(e) => {
            const v = e.target.value as ConnectWhat | "none";
            if (v === "none") setConnect(undefined);
            else setConnect(laid({ ...(connect ?? {}), what: v } as ConnectLook, { p: v === "percentile" ? (connect?.p ?? CONNECT_DEFAULTS.percentile) : undefined }));
          }}
        />
        {connect?.what === "percentile" && (
          <Num label="Connect percentile" value={connect.p} lo={0} hi={100} unit="%" placeholder={String(CONNECT_DEFAULTS.percentile)} off={!scopeAll} onSet={(v) => patch({ p: v ?? CONNECT_DEFAULTS.percentile })} />
        )}
      </div>
      {groupColumn && <div className="qzk-ds-meta">Points of one row need the groups to be columns: the rows of a group-by column each belong to one group.</div>}
      {hasSubgroups && <div className="qzk-ds-meta">With sub-groups the line joins the boxes inside a group only; it is cut where the group changes.</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Colour</span>
        <Well label="Connect colour" value={connect?.color} fallback="#000000" onChange={(c) => !off && patch({ color: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Connect width" value={connect?.width} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(CONNECT_DEFAULTS.width)} off={off} onSet={(v) => patch({ width: v })} />
      </div>
      {!off && (
        <SeriesDashControl
          channel={0} style={line} drawnLine={connect?.line ?? "solid"}
          setSeriesStyle={(_c, p) => patch({
            line: p.line === undefined || p.line === "solid" ? undefined : (p.line as ConnectLook["line"]),
            dash: p.line === "custom" && Array.isArray(p.dash) ? p.dash : undefined,
          })}
        />
      )}
    </div>
  );
}

export function CurveTab({ look, set, base }: TabProps): ReactNode {
  const curve = look.curve;
  const patch = (q: Partial<CurveLook>): void => curve && set({ curve: laid(curve, q) } as Partial<BoxLook>);
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Curve</span>
        <Select
          aria-label="Curve beside the box" value={curve?.kind ?? "none"} options={(["none", ...CURVE_KINDS] as const).map((v) => ({ value: v, label: CURVE_NAMES[v] }))}
          onChange={(e) => set({ curve: e.target.value === "none" ? undefined : { ...(curve ?? {}), kind: e.target.value as CurveKind } } as Partial<BoxLook>)}
        />
        <span className="qzk-ds-meta">on the right of the box; the kernel is the violin's</span>
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Line</span>
        <Well label="Curve colour" value={curve?.color} fallback={base} onChange={(c) => patch({ color: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Curve width" value={curve?.width} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(CURVE_DEFAULTS.width)} off={!curve} onSet={(v) => patch({ width: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Fill</span>
        <Well label="Curve fill colour" value={curve?.fill} fallback={base} onChange={(c) => patch({ fill: c })} />
        <span className="qzk-ds-meta">opacity</span>
        <Num label="Curve fill opacity" value={curve?.fillAlpha} lo={0} hi={100} scale={100} unit="%" placeholder={String(CURVE_DEFAULTS.fillAlpha * 100)} off={!curve} onSet={(v) => patch({ fillAlpha: v })} />
      </div>
    </div>
  );
}
