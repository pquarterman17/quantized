// Test chooser (#26) — view. A draggable ToolWindow: pick groups (columns, or
// value-by-category), get a recommended test with its assumption checks shown
// as plain-language reasons, run it one-click, and land the result as a #36
// report. Thin — all state/logic lives in useStatsChooser.

import { fmtNum } from "../../../lib/format";
import { useApp } from "../../../store/useApp";
import { useStatsTestsStore } from "../../../store/statsTests";
import ToolFooter from "../../overlays/ToolFooter";
import ToolWindow from "../../overlays/ToolWindow";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import BlockedResultNote, { resultBlocked } from "../analysisselection/BlockedResultNote";
import StatsInputReview from "../analysisselection/StatsInputReview";
import { chooserRows } from "../analysisselection/statsInputReviewRows";
import { Checkbox } from "../../primitives/Checkbox";
import { DataTable } from "../../primitives/DataTable";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { Button, Select, StatusDot } from "../../primitives";
import { resultRows } from "../../../lib/statschooser";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { useStatsChooser } from "./useStatsChooser";

export default function StatsChooserPanel() {
  const setOpen = useApp((s) => s.setStatsChooserOpen);
  const c = useStatsChooser();
  const colOptions = c.columns.map((col) => ({ value: String(col.index), label: col.label }));
  const byOptions = c.groupColumns.map((col) => ({ value: String(col.index), label: col.label }));
  const faint = { color: "var(--text-faint)" } as const;

  return (
    <ToolWindow id="statschooser" title="Test chooser" width={400} dockable onClose={() => setOpen(false)}>
      {!c.active ? (
        <div className="qzk-helptext" style={faint}>
          Select a dataset to analyze.
        </div>
      ) : (
        <>
          <StatsInputReview inputs={c.inputs} rows={chooserRows(c.inputs, { ...c, paired: c.paired && c.pairable })} />
          <AnalysisRangeSection toolId="statschooser" active={c.active} noun="Test range" rowsOnly />
          <SegmentedControl
            options={[
              { value: "columns", label: "Columns as groups" },
              { value: "groupby", label: "Value by category" },
            ]}
            value={c.mode}
            onChange={c.setMode}
          />

          {c.mode === "columns" ? (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
              {c.columns.map((col) => (
                <Checkbox
                  key={col.index}
                  checked={c.cols.includes(col.index)}
                  onChange={() => c.toggleCol(col.index)}
                >
                  {col.label}
                </Checkbox>
              ))}
            </div>
          ) : (
            <div style={{ marginTop: 8 }}>
              <label className="qzk-field-lbl">Value</label>
              <Select aria-label="Value"
                options={colOptions}
                value={String(c.valueCol)}
                onChange={(e) => c.setValueCol(Number(e.target.value))}
              />
              <label className="qzk-field-lbl" style={{ marginTop: 6 }}>
                Group by
              </label>
              <Select aria-label="Group by"
                options={byOptions}
                value={String(c.byCol)}
                onChange={(e) => c.setByCol(Number(e.target.value))}
              />
              {!c.byIsCategorical && (
                <div className="qzk-ds-meta" style={{ ...faint, marginTop: 4 }}>
                  ⚠ group column looks continuous — every distinct value becomes a group
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
            <span className="qzk-ds-meta" style={faint}>
              {c.groups.length} group{c.groups.length === 1 ? "" : "s"} ·{" "}
              {c.groups.map((g) => g.values.length).join(" / ") || "—"} pts
            </span>
            <span style={{ flex: 1 }} />
            <Checkbox
              checked={c.paired && c.pairable}
              disabled={!c.pairable}
              onChange={(checked) => c.setPaired(checked)}
            >
              paired
            </Checkbox>
          </div>

          {c.error && (
            <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--danger)" }}>
              {c.error}
            </div>
          )}

          {c.stale && <OutOfDateNote block>the rows or data changed after this answer. Ask again.</OutOfDateNote>}

          {c.rec && (
            <div style={{ marginTop: 10 }}>
              <StatusDot
                tone={c.rec.parametric ? "ok" : "warn"}
                label={
                  <span>
                    <strong>{c.rec.recommendation}</strong> ·{" "}
                    {c.rec.parametric ? "parametric" : "nonparametric"}
                  </span>
                }
              />
              <ul className="qzk-reason-list">
                {c.rec.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              <Button size="sm" disabled={c.busy || c.stale} title={c.stale ? "Out of date: ask which test again" : undefined} onClick={() => void c.runRecommended()}>
                Run {c.rec.recommendation}
              </Button>
            </div>
          )}

          {resultBlocked(c.inputs) ? <BlockedResultNote /> : c.testResult && (
            <div style={{ marginTop: 10 }}>
              <DataTable
                columns={["stat", "value"]}
                rows={resultRows(c.testResult).map(([k, v]) => [
                  k,
                  typeof v === "number" ? fmtNum(v) : v,
                ])}
              />
              {c.posthoc && c.posthoc.length > 0 && (
                <div style={{ marginTop: 10, overflowX: "auto" }}>
                  <div className="qzk-field-lbl">Tukey HSD (all pairs)</div>
                  <DataTable
                    columns={["A", "B", "diff", "p", "CI low", "CI high", "sig."]}
                    rows={c.posthoc.map((pr) => [pr.a, pr.b, fmtNum(pr.diff), fmtNum(pr.p), fmtNum(pr.ciLow), fmtNum(pr.ciHigh), pr.significant ? "yes" : "no"])}
                  />
                </div>
              )}
              {c.posthocError && (
                <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--danger)" }}>Tukey HSD did not run: {c.posthocError}</div>
              )}
              <div style={{ marginTop: 8 }}>
                <Button size="sm" disabled={c.busy || c.stale} title={c.stale ? "Out of date: ask which test again" : undefined} onClick={() => void c.toReport()}>
                  Add to report
                </Button>
              </div>
            </div>
          )}
          <ToolFooter
            primary={{
              label: "Which test?",
              busy: c.busy,
              busyLabel: "Checking…",
              // A lazy Origin preview has no groups yet; the click queues behind the full load.
              disabledReason: c.groups.length === 0 && !c.active.pending ? "Choose at least one group first." : null,
              run: () => void c.recommend(),
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              title="Open normality, paired, Dunnett, two-way ANOVA, regression and power tests."
              onClick={() => useStatsTestsStore.getState().setOpen(true)}
            >
              More tests…
            </Button>
          </ToolFooter>
        </>
      )}
    </ToolWindow>
  );
}
