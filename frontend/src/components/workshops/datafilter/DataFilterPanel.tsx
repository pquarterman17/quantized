// Local data filter (#53) — view. A draggable ToolWindow with one control per
// column: a min/max range for continuous columns, a level checklist for
// categorical ones. Edits write to the dataset's `filter`; because analysisData
// folds the filter into the analysis view, Tabulate + Distribution update live.
// Thin — classification + commit logic live in useDataFilter.

import { useState } from "react";

import { fmtNum } from "../../../lib/format";
import FilterChips from "../../Stage/worksheet/FilterChips";
import ToolWindow from "../../overlays/ToolWindow";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { Button } from "../../primitives";
import { RangeSlider } from "../../primitives/RangeSlider";
import { useApp } from "../../../store/useApp";
import DataFilterTextColumns from "./DataFilterTextColumns";
import { type FilterColumn, useDataFilter } from "./useDataFilter";

// Empty or partial ("-", "1.") input parses to undefined (leave the bound open)
// and is not committed; only a finite value or a cleared field changes the filter.
const parseBound = (s: string): { commit: boolean; value: number | undefined } => {
  const t = s.trim();
  if (t === "") return { commit: true, value: undefined };
  const n = Number(t);
  return Number.isFinite(n) ? { commit: true, value: n } : { commit: false, value: undefined };
};

export default function DataFilterPanel() {
  const setOpen = useApp((s) => s.setDataFilterOpen);
  const endHistoryRun = useApp((s) => s.endHistoryRun);
  const activeId = useApp((s) => s.activeId);
  const f = useDataFilter();
  // Local text per range field, keyed by dataset so a switch starts fresh.
  const [text, setText] = useState<Record<string, string>>({});
  const key = (col: number, which: "min" | "max") => `${activeId}:${col}:${which}`;

  function onRange(c: FilterColumn, which: "min" | "max", raw: string): void {
    setText((t) => ({ ...t, [key(c.index, which)]: raw }));
    const p = parseBound(raw);
    if (!p.commit) return;
    const curMin = c.current?.min;
    const curMax = c.current?.max;
    if (which === "min") f.setRange(c.index, p.value, curMax);
    else f.setRange(c.index, curMin, p.value);
  }

  const boundText = (c: FilterColumn, which: "min" | "max"): string => {
    const k = key(c.index, which);
    if (k in text) return text[k];
    const v = which === "min" ? c.current?.min : c.current?.max;
    return v !== undefined ? String(v) : "";
  };

  // The slider is the source of truth once dragged: clear any in-progress
  // free-text edits for this column so the NumberField readouts pick up the
  // committed value instead of a stale partial string. A thumb still parked
  // at the column's own data extreme commits as an open bound (undefined),
  // matching the NumberField's "blank = unconstrained" semantics — only the
  // thumb that actually moved off the domain edge becomes an explicit predicate.
  function onSlide(c: FilterColumn, lo: number, hi: number): void {
    setText((t) => {
      const next = { ...t };
      delete next[key(c.index, "min")];
      delete next[key(c.index, "max")];
      return next;
    });
    const min = c.dataMin != null && lo <= c.dataMin ? undefined : lo;
    const max = c.dataMax != null && hi >= c.dataMax ? undefined : hi;
    f.setRange(c.index, min, max);
  }

  return (
    <ToolWindow id="datafilter" title="Data filter" width={340} onClose={() => setOpen(false)}>
      {!f.hasData ? (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          Select a dataset to filter.
        </div>
      ) : (
        <>
          {f.mismatched > 0 && (
            <div role="status" className="qzk-ds-meta" style={{ marginBottom: 10, color: "var(--warn)" }}>
              {f.mismatched} saved filter {f.mismatched === 1 ? "rule is" : "rules are"} paused because the column type changed;
              change the type back, edit that column, or Clear all filters.
            </div>
          )}
          {f.sheet && f.entries.length > 0 && (
            // The conditions of the worksheet's filter bar are this filter too: switch one off or delete it here.
            <div data-filter-chips style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 10 }}>
              <FilterChips
                ds={f.sheet}
                entries={f.entries}
                listName="saved"
                onToggle={(i) => { endHistoryRun(); f.toggleEntry(i); endHistoryRun(); }}
                onRemove={(i) => { endHistoryRun(); f.removeEntry(i); endHistoryRun(); }}
              />
            </div>
          )}
          <div style={{ maxHeight: 320, overflowY: "auto", display: "grid", gap: 10 }}>
            {f.columns.map((c) => (
              <div key={c.index}>
                <label className="qzk-field-lbl">{c.label}</label>
                {c.kind === "range" ? (
                  // `onPointerDown`/`onFocus`/`onKeyDown` mark where one filter
                  // GESTURE begins. Both controls below fire on every `input`
                  // event, so the store coalesces consecutive edits into one
                  // undo entry — and coalescing with no terminator folded a drag
                  // now into a drag an hour ago (review round). This is the
                  // terminator: closing the previous run means the next event
                  // starts a fresh entry. Capture phase, so it lands before the
                  // control's own handler fires.
                  //
                  // `onKeyDown` is not redundant with `onPointerDown`: a native
                  // range input is arrow/Home/End/PageUp operable, and the
                  // NumberField is reached by Tab.
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                    onPointerDownCapture={endHistoryRun}
                    onFocusCapture={endHistoryRun}
                    onKeyDownCapture={endHistoryRun}
                  >
                    {c.dataMin != null && c.dataMax != null && c.dataMax > c.dataMin && (
                      <RangeSlider
                        min={c.dataMin}
                        max={c.dataMax}
                        lo={c.current?.min ?? c.dataMin}
                        hi={c.current?.max ?? c.dataMax}
                        onChange={(lo, hi) => onSlide(c, lo, hi)}
                        loLabel={`${c.label} minimum`}
                        hiLabel={`${c.label} maximum`}
                      />
                    )}
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <NumberField aria-label={`${c.label} minimum value`}
                        value={boundText(c, "min")}
                        onChange={(v) => onRange(c, "min", v)}
                        placeholder="min"
                        width={80}
                      />
                      <span style={{ color: "var(--text-faint)" }}>–</span>
                      <NumberField aria-label={`${c.label} maximum value`}
                        value={boundText(c, "max")}
                        onChange={(v) => onRange(c, "max", v)}
                        placeholder="max"
                        width={80}
                      />
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
                    {c.levels.map((lv, levelIndex) => {
                      const allowed =
                        c.current?.kind === "set" && c.current.values
                          ? c.current.values.includes(lv)
                          : true; // no predicate → all levels allowed
                      return (
                        <Checkbox
                          key={lv}
                          checked={allowed}
                          onChange={() => {
                            // A checkbox click is a DISCRETE gesture: each one
                            // gets its own undo entry, or three level toggles
                            // would collapse into one Ctrl+Z (review finding 9).
                            endHistoryRun();
                            f.toggleLevel(c.index, lv);
                          }}
                        >
                          {c.levelLabels[levelIndex] ?? fmtNum(lv)}
                        </Checkbox>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {f.sheet && <DataFilterTextColumns ds={f.sheet} entries={f.entries} setText={f.setTextEntry} onGesture={endHistoryRun} />}
          </div>

          <div style={{ marginTop: 10 }}>
            <Checkbox
              checked={f.hideOnPlot && f.active}
              disabled={!f.active}
              onChange={(on) => {
                endHistoryRun();
                f.setHideOnPlot(on);
              }}
              title={f.active ? "Off: filtered rows are drawn grey, or not at all, as the excluded-rows preference says. On: never drawn, in the graph and in an exported figure; a faceted, encoded or broken-axis plot then also leaves out the rows you excluded by hand, which are grey otherwise." : "Set a filter first: there are no filtered rows to hide."}
            >
              Hide filtered rows on the graph
            </Checkbox>
          </div>
          <div
            style={{
              marginTop: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
              showing {f.kept} of {f.total} rows
            </span>
            <Button
              size="sm"
              disabled={!f.active}
              onClick={() => {
                setText({});
                f.clear();
              }}
            >
              Clear filter
            </Button>
          </div>
        </>
      )}
    </ToolWindow>
  );
}
