// Plot setup (plan item 43): choose X, Y, Y error, X error and Label per
// column for THIS plot, independent of the column designations. Opened by
// "Plot selection" when the X is ambiguous (seeded with the selection), from
// the worksheet column menu, or from the Plot setup command (seeded with the
// plot as it is). Apply writes one undo step (lib/plotSetupApply.ts). The
// second tab lists every plot with its columns and row window.

import { useId, useMemo, useState } from "react";

import { effectiveDesignations } from "../../../lib/columnmeta";
import { liveRoles, OWN_X, planPlotSetup, selectionRoles, withRole, type PlotRole, type PlotSetupSeed } from "../../../lib/plotSetup";
import { applyPlotSetup, pickRowNumberAndApply } from "./plotSetupApply";
import { ownXLabelOf } from "../../../lib/plotSetupLabels";
import { ROW_NUMBER_LABEL, rowNumberChannel } from "../../../lib/rowNumberColumn";
import { useApp } from "../../../store/useApp";
import PlotListTab from "./PlotListTab";
import PopupTabs from "./PopupTabs";
import { Button } from "../../primitives/ButtonSelect";

const SETUP_TABS = ["roles", "plots"] as const;

const ROLES: readonly [PlotRole, string][] = [["x", "X"], ["y", "Y"], ["yErr", "Y err"], ["xErr", "X err"], ["label", "Label"]];
const ROW_NUMBER_ROW = -2; // the virtual "Row number" row of a sheet that has no such column yet
const cell = { textAlign: "center", padding: "2px 6px" } as const;

export default function PlotSetupDialog({ seed, onClose }: { seed?: PlotSetupSeed; onClose: () => void }) {
  const datasets = useApp((s) => s.datasets);
  const activeId = useApp((s) => s.activeId);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const pointLabels = useApp((s) => s.pointLabels);
  const ds = datasets.find((d) => d.id === (seed?.datasetId ?? activeId)) ?? null;
  const [tab, setTab] = useState<(typeof SETUP_TABS)[number]>("roles");
  const [roles, setRoles] = useState<Record<number, PlotRole>>(() => {
    if (!ds) return {};
    const live = { xKey, yKeys, pointLabels };
    return seed?.cols ? selectionRoles(ds, live, seed.cols, seed.mode ?? "replace") : liveRoles(ds, live);
  });
  const problemsId = useId();
  const desig = useMemo(() => (ds ? effectiveDesignations(ds.data, ds.columnDesignations) : []), [ds]);
  // A sheet without a "Row number" column offers it as a virtual first-class X row; Apply adds the column (store/rowNumberX).
  const virtualRows = ds !== null && rowNumberChannel(ds) === null;
  const wantsRows = virtualRows && roles[ROW_NUMBER_ROW] === "x";
  const planRoles = wantsRows ? withRole(Object.fromEntries(Object.entries(roles).filter(([c]) => Number(c) !== ROW_NUMBER_ROW)), OWN_X, "x") : roles;
  const result = ds ? planPlotSetup(ds, planRoles, pointLabels) : { plan: null, problems: ["No dataset to plot."] };
  const rows = ds ? [OWN_X, ...(virtualRows ? [ROW_NUMBER_ROW] : []), ...ds.data.labels.keys()] : [];

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <PopupTabs tabs={SETUP_TABS} tab={tab} onTab={setTab} label="Plot setup" idPrefix="setup" labels={{ roles: "Roles", plots: "Plot list" }} />
      {tab === "plots" ? (
        <PlotListTab onShow={onClose} />
      ) : !ds ? (
        <p className="qzk-helptext">Open a worksheet first.</p>
      ) : (
        <>
          <p className="qzk-helptext">
            Pick a role for each column of {ds.name}. This sets the graph only; the columns&apos; designations are not changed.
          </p>
          <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr><th style={{ textAlign: "left" }}>Column</th>{ROLES.map(([r, t]) => <th key={r} style={cell}>{t}</th>)}<th style={cell}>None</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const name = c === OWN_X ? `${ownXLabelOf(ds.data)} (sheet's own X)` : c === ROW_NUMBER_ROW ? `${ROW_NUMBER_LABEL} (adds a column)` : ds.data.labels[c] ?? `column ${c + 1}`;
                  const hint = c >= 0 && desig[c] ? desig[c] : "";
                  return (
                    <tr key={c}>
                      <th scope="row" style={{ textAlign: "left", fontWeight: "normal" }}>
                        {name}{hint && <span className="qzk-ds-meta"> · {hint}</span>}
                      </th>
                      {ROLES.map(([r, t]) => (
                        <td key={r} style={cell}>
                          <input
                            type="radio"
                            name={`role-${c}`}
                            aria-label={`${name}: ${t}`}
                            disabled={(c === OWN_X || c === ROW_NUMBER_ROW) && r !== "x"}
                            checked={roles[c] === r}
                            onChange={() => setRoles((cur) => withRole(cur, c, r))}
                          />
                        </td>
                      ))}
                      <td style={cell}>
                        <input
                          type="radio"
                          name={`role-${c}`}
                          aria-label={`${name}: not used`}
                          checked={roles[c] === undefined}
                          onChange={() => setRoles((cur) => withRole(cur, c, null))}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {result.problems.length > 0 && (
            <ul id={problemsId} style={{ margin: 0, paddingLeft: 18, color: "var(--danger)" }}>
              {result.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button type="button" onClick={onClose}>Cancel</Button>
            <Button
              type="button" variant="primary"
              disabled={!result.plan} disabledReason={!result.plan && "Fix the column choices first."}
              aria-describedby={result.problems.length > 0 ? problemsId : undefined}
              onClick={() => {
                if (!result.plan) return;
                if (wantsRows) pickRowNumberAndApply(ds.id, planRoles, pointLabels);
                else applyPlotSetup(ds.id, result.plan);
                onClose();
              }}
            >
              Apply
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
