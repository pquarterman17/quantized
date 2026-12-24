// Tabulate workshop — state hook (v2, JMP_GAP_PLAN J6). Groups multiple value
// columns of the active dataset by up to 3 NESTED "by" columns (lib/tabulate's
// tabulateNested), computing a user-chosen stat set from the v2 catalog
// (STAT_KEYS). Reads the dataset's ANALYSIS view (lib/rowstate.analysisData)
// so excluded rows (#50) and the local filter (#53) drop from the summary —
// guard #11. Group-level numeric codes are resolved to their text category
// labels the same way plots do (lib/barlayout.resolveCategoryLabels), so
// TSV/report output never leaks ordinal codes. The table can be exported as a
// new library dataset (group columns + selected stat columns as numeric
// channels — the grand-total row, if any, is a preview/TSV/report-only
// convenience and is not part of that export) or emitted as a #36 report
// sheet (one record per row, group columns holding their resolved labels).

import { useEffect, useMemo, useRef, useState } from "react";

import { reportEmit } from "../../../lib/api";
import { categoryLevels, resolveCategoryLabels } from "../../../lib/barlayout";
import {
  STAT_KEYS,
  type StatKey,
  type TabRow,
  tabulateNested,
} from "../../../lib/tabulate";
import { tsvCell } from "../../../lib/csvCell";
import { channelModelingType, isCategorical } from "../../../lib/modeling";
import type { Dataset } from "../../../lib/types";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { toast } from "../../../store/toasts";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { rowsAreSampled } from "../../../lib/rowSidecars";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { withTextGroupChannels } from "../../../lib/groupableColumns";
import { useGroupableActive } from "../useGroupableActive";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { useReopenSeed } from "../resultcommit/useReopenSession";
import { tabulateOutput } from "./tabulateExport";
import { tabulateSubsetOf, tabulateView, useTabulateView } from "./tabulateRange";
import { colValues, firstCategorical, firstContinuous, moveInArray, seedPicks } from "./tabulateColumns";

const TABULATE_PRODUCER = { id: "tabulate", label: "Tabulate", version: 1 } as const;

const NO_ROWS = "No finite rows to summarize, so nothing was exported.";

/** A selectable column: -1 is the x column, 0.. are channels. */
export interface TabulateColumn {
  index: number;
  label: string;
}

/** Up to this many nested group-by columns (JMP_GAP_PLAN J6 acceptance). */
export const MAX_GROUP_COLS = 3;

/** The stat keys checked by default — the legacy v1 six, so a fresh Tabulate
 *  open reads exactly like v1 did. */
const DEFAULT_STAT_KEYS: readonly StatKey[] = ["count", "mean", "sd", "min", "max", "median"];

export interface TabulateState {
  hasData: boolean;
  /** Set while the table on screen is built from a lazy worksheet's sampled preview. */
  previewNote: string | null;
  /** The active dataset's id, or null — feeds the ZoneWell drop-target guard
   *  so a channel dragged from a different dataset is rejected (v1
   *  single-dataset, mirrors Graph Builder's wells). */
  datasetId: string | null;
  columns: TabulateColumn[];
  /** Nested group-by columns, outermost first, 1..MAX_GROUP_COLS. */
  groupCols: number[];
  /** Value columns to summarize, 1..n. */
  valueCols: number[];
  /** Currently-checked stats, in STAT_KEYS catalog order. */
  statKeys: StatKey[];
  /** Append a grand-total row (every finite value, ignoring grouping). */
  grandTotal: boolean;
  setGrandTotal: (v: boolean) => void;
  addGroupCol: (i: number) => void;
  removeGroupCol: (i: number) => void;
  moveGroupCol: (i: number, direction: -1 | 1) => void;
  addValueCol: (i: number) => void;
  removeValueCol: (i: number) => void;
  moveValueCol: (i: number, direction: -1 | 1) => void;
  toggleStat: (k: StatKey) => void;
  rows: TabRow[];
  /** Channel names of the group-by columns (NOT their per-row level labels —
   *  see `levelLabel` for those). */
  groupLabels: string[];
  /** Channel names of the value columns. */
  valueLabels: string[];
  /** The resolved text label for `row`'s group level at nesting `depth`
   *  ("Total" at depth 0 / "" deeper for the grand-total row). */
  levelLabel: (row: TabRow, depth: number) => string;
  /** True when EVERY group-by column reads as categorical (few discrete
   *  levels). Any continuous column in the mix yields one row per observed
   *  numeric value — the panel warns. */
  groupIsCategorical: boolean;
  exportDataset: () => void;
  /** Why "Export → dataset" is unavailable (already exported); null when enabled. */
  exportDisabledReason: string | null;
  /** The output a commit replaces (opened from its result, Replace chosen), else null. */
  replacing: string | null;
  toTSV: () => string;
  /** Resolve a pending Origin preview before returning clipboard text. */
  copyTSV: () => Promise<{ text: string; rows: number } | null>;
  /** True while the #36 report emission is in flight (disables the button). */
  reportBusy: boolean;
  /** Emit the on-screen table as a #36 stats_table report (one record per
   *  row, including the grand-total row when shown) into the Library Reports
   *  viewer. */
  toReport: () => Promise<void>;
  /** Preset Apply: load a whole layout into the draft (never runs or commits). */
  applyLayout: (layout: TabulateLayout) => void;
  /** The panel started from a reopened result (it outranks a preset). */
  fromResult: boolean;
}

/** The settings a Tabulate preset holds, as the panel stores them (column indices). */
export interface TabulateLayout {
  groupCols: number[];
  valueCols: number[];
  statKeys: StatKey[];
  grandTotal: boolean;
}

export function useTabulate(): TabulateState {
  const active = useActiveDataset();
  // The same sheet with its CSV text columns appended as group columns (see useGroupableActive).
  // Columns, picks and rows read it; the commit's source and fingerprint stay on `active`.
  const grouped = useGroupableActive();
  const setStatus = useApp((s) => s.setStatus);
  const [reportBusy, setReportBusy] = useState(false);

  // Analysis view: excluded/filtered rows pruned so the summary matches the
  // worksheet's (guard #11 — read rows only through lib/rowstate).
  // Narrowed to Tabulate's OWN row range (and the selected rows it was offered), which the input line states.
  const data = useTabulateView(active, grouped).data;

  const columns = useMemo<TabulateColumn[]>(() => {
    if (!grouped) return [];
    const xName = String(grouped.data.metadata?.["x_column_name"] ?? "x");
    return [
      { index: -1, label: xName },
      ...grouped.data.labels.map((lab, i) => ({ index: i, label: lab })),
    ];
  }, [grouped]);

  // Defaults mirror v1: group by the first categorical channel (else the
  // first channel); value = the first continuous channel that isn't grouped.
  // "Open in Tabulate" (lane RO) starts from the recorded layout instead.
  const seed = useReopenSeed(TABULATE_PRODUCER.id, active?.id)?.settings;
  const [groupCols, setGroupCols] = useState<number[]>(() => seedPicks(seed?.groupCols, seed?.groupLabels, [firstCategorical(active) ?? 0], grouped, active));
  const [valueCols, setValueCols] = useState<number[]>(() => seedPicks(seed?.valueCols, seed?.valueLabels, [
    firstContinuous(active, [firstCategorical(active) ?? 0]),
  ], grouped, active));
  const [statKeys, setStatKeys] = useState<StatKey[]>(() => {
    const recorded = Array.isArray(seed?.statKeys) ? seed.statKeys : null;
    return recorded ? STAT_KEYS.filter((key) => recorded.includes(key)) : [...DEFAULT_STAT_KEYS];
  });
  const [grandTotal, setGrandTotal] = useState(() => seed?.grandTotal === true);
  const [queuedAction, setQueuedAction] = useState<{ kind: "export" | "report"; key: string; id: string; resolved: Dataset | null } | null>(null);
  useFollowColumnPicks(grouped, (follow) => {
    const keep = (cols: number[]) => cols.map(follow).filter((c): c is number => c !== null);
    const [groups, values] = [keep(groupCols), keep(valueCols)];
    if (groups.join() !== groupCols.join()) setGroupCols(groups.length ? groups : [firstCategorical(active) ?? 0]);
    if (values.join() !== valueCols.join()) setValueCols(values.length ? values : [firstContinuous(active, groups)]);
  });
  const pendingSeq = useRef(0);
  const copySeq = useRef(0);

  const rows = useMemo(() => {
    if (!data || groupCols.length === 0 || valueCols.length === 0) return [];
    return tabulateNested(
      groupCols.map((c) => colValues(data, c)),
      valueCols.map((c) => colValues(data, c)),
      { grandTotal },
    );
  }, [data, groupCols, valueCols, grandTotal]);

  // Text-label resolution per group column (lib/barlayout — the same
  // metadata-text-column-then-numeric-fallback rule plots use), memoized per
  // (data, groupCols) so a level lookup is O(1) per row/depth.
  const labelMaps = useMemo(() => {
    if (!data) return [];
    return groupCols.map((c) => {
      const levels = categoryLevels(data, c);
      const labels = resolveCategoryLabels(data, c, levels);
      const m = new Map<number, string>();
      levels.forEach((lvl, i) => m.set(lvl, labels[i]));
      return m;
    });
  }, [data, groupCols]);

  const labelOf = (i: number) => columns.find((c) => c.index === i)?.label ?? (i < 0 ? "x" : `col ${i}`);
  const groupLabels = groupCols.map(labelOf);
  const valueLabels = valueCols.map(labelOf);
  const groupIsCategorical =
    !!grouped && groupCols.every((c) => c >= 0 && isCategorical(channelModelingType(grouped, c)));

  function levelLabel(row: TabRow, depth: number): string {
    if (row.isTotal) return depth === 0 ? "Total" : "";
    const lvl = row.levels[depth];
    return labelMaps[depth]?.get(lvl) ?? String(lvl);
  }

  function headerLabels(): string[] {
    return [...groupLabels, ...valueLabels.flatMap((vl) => statKeys.map((k) => `${vl} ${k}`))];
  }

  function rowCells(row: TabRow): (string | number)[] {
    const groupCells = groupCols.map((_, d) => levelLabel(row, d));
    const statCells = valueCols.flatMap((_, vi) => statKeys.map((k) => row.values[vi][k]));
    return [...groupCells, ...statCells];
  }

  const actionKey = JSON.stringify({
    datasetId: active?.id ?? null,
    groupCols,
    valueCols,
    statKeys,
    grandTotal,
  });
  const actionKeyRef = useRef(actionKey);
  actionKeyRef.current = actionKey;

  function queuePending(kind: "export" | "report"): boolean {
    if (!active?.pending) return false;
    const id = active.id;
    const request = ++pendingSeq.current;
    setQueuedAction({ kind, key: actionKey, id, resolved: null });
    if (kind === "report") setReportBusy(true);
    setStatus(`Loading full data for "${active.name}" — ${kind} will continue automatically`);
    void useApp.getState().resolveDataset(id).then((resolved) => {
      if (request !== pendingSeq.current) return;
      if (resolved) {
        setQueuedAction({ kind, key: actionKey, id, resolved });
      } else {
        setQueuedAction(null);
        setReportBusy(false);
        setStatus(`Could not finish ${kind} because the full dataset is unavailable; re-import the source to continue`, "danger");
      }
    }).catch((e: unknown) => {
      if (request !== pendingSeq.current) return;
      setQueuedAction(null);
      setReportBusy(false);
      setStatus(`Could not finish ${kind} because the full dataset failed to load (${e instanceof Error ? e.message : "unknown error"})`, "danger");
    });
    return true;
  }

  // One undo step, no duplicate on a repeat click, stale when the source
  // changes (store/analysisOutputCommit.ts). The summary is a pure function of
  // the analysis view and these controls, so they key the commit.
  const dataRows = rows.filter((r) => !r.isTotal);
  const commit = useAnalysisCommit(active && !active.pending && dataRows.length ? {
    producer: TABULATE_PRODUCER,
    sourceId: active.id,
    computedOn: analysisDataFingerprint(active),
    settings: { groupCols, valueCols, groupLabels, valueLabels, statKeys, grandTotal, rows: dataRows.length },
    status: `tabulated ${valueLabels.join(", ")} by ${groupLabels.join(" × ")} (${dataRows.length} rows)`,
    output: () => tabulateOutput(dataRows, groupCols, valueCols, statKeys, groupLabels, labelOf),
    ...(data ? { views: [data] } : {}), // the rows read under Tabulate's own range, not the whole view
  } : null);

  function exportDataset(): void {
    if (queuePending("export")) return;
    if (!rows.length) {
      setStatus(NO_ROWS);
      return;
    }
    if (!dataRows.length) {
      setStatus("nothing to export (only the grand-total row is present)");
      return;
    }
    if (commit.disabledReason) return;
    const out = commit.commit();
    if (out?.kind === "created" || out?.kind === "replaced") rememberRun();
  }

  // Last used is written by a successful export or report, never by Apply (preset contract P4).
  const rememberRun = () => void import("./presetAdapter").then((m) => m.recordTabulateRun(columns, { groupCols, valueCols, statKeys, grandTotal })).catch(() => undefined);

  function toTSV(): string {
    const header = headerLabels().map(tsvCell).join("\t");
    const body = rows.map((r) => rowCells(r).map((c) => tsvCell(String(c))).join("\t"));
    return [header, ...body].join("\n");
  }

  function tsvForDataset(source: Dataset): { text: string; rows: number } | null {
    const own = tabulateSubsetOf(source.id);
    const resolved = tabulateView(withTextGroupChannels(source), own.range, own.picked).data;
    if (!resolved) return null;
    const resolvedRows = tabulateNested(
      groupCols.map((c) => colValues(resolved, c)),
      valueCols.map((c) => colValues(resolved, c)),
      { grandTotal },
    );
    const sourceLabel = (i: number) => i < 0
      ? String(source.data.metadata?.["x_column_name"] ?? "x")
      : (source.data.labels[i] ?? `col ${i}`);
    const resolvedGroupLabels = groupCols.map(sourceLabel);
    const resolvedValueLabels = valueCols.map(sourceLabel);
    const maps = groupCols.map((c) => {
      const levels = categoryLevels(resolved, c);
      const labels = resolveCategoryLabels(resolved, c, levels);
      return new Map(levels.map((level, i) => [level, labels[i]]));
    });
    const headers = [
      ...resolvedGroupLabels,
      ...resolvedValueLabels.flatMap((label) => statKeys.map((key) => `${label} ${key}`)),
    ];
    const body = resolvedRows.map((row) => {
      const groups = groupCols.map((_, depth) => row.isTotal
        ? (depth === 0 ? "Total" : "")
        : (maps[depth]?.get(row.levels[depth]) ?? String(row.levels[depth])));
      const stats = valueCols.flatMap((_, vi) => statKeys.map((key) => row.values[vi][key]));
      return [...groups, ...stats].map((c) => tsvCell(String(c ?? ""))).join("\t");
    });
    return { text: [headers.map(tsvCell).join("\t"), ...body].join("\n"), rows: resolvedRows.length };
  }

  async function copyTSV(): Promise<{ text: string; rows: number } | null> {
    if (!active) return null;
    if (!active.pending) return { text: toTSV(), rows: rows.length };
    const key = actionKey;
    const request = ++copySeq.current;
    setStatus(`Loading full data for "${active.name}" — copy will continue automatically`);
    try {
      const resolved = await useApp.getState().resolveDataset(active.id);
      if (request !== copySeq.current) return null;
      if (!resolved) {
        setStatus("Could not copy the table because the full dataset is unavailable; re-import the source to continue", "danger");
        return null;
      }
      if (actionKeyRef.current !== key) {
        setStatus("Full data loaded, but copy was skipped because the Tabulate setup changed");
        return null;
      }
      return tsvForDataset(resolved);
    } catch (e) {
      if (request === copySeq.current) {
        setStatus(`Could not copy the table because the full dataset failed to load (${e instanceof Error ? e.message : "unknown error"})`, "danger");
      }
      return null;
    }
  }

  // Functional (prev-based) setState throughout this block — several
  // callers (ZoneWell's click-to-assign + drag, and test code exercising
  // more than one mutation per tick) can fire two of these in the same React
  // batch; reading the outer `groupCols`/`valueCols` closures instead would
  // let the second call clobber the first's effect instead of composing.
  // The cap/duplicate TOAST is the one exception — it's informational only,
  // so a same-tick staleness there is harmless and keeps the message call
  // out of the (possibly double-invoked under StrictMode) updater.

  function addGroupCol(i: number): void {
    if (groupCols.length >= MAX_GROUP_COLS && !groupCols.includes(i)) {
      toast(`Tabulate nests up to ${MAX_GROUP_COLS} group columns`, "info");
    }
    setGroupCols((prev) => (prev.includes(i) || prev.length >= MAX_GROUP_COLS ? prev : [...prev, i]));
  }

  function removeGroupCol(i: number): void {
    setGroupCols((prev) => {
      const next = prev.filter((c) => c !== i);
      return next.length ? next : [firstCategorical(active) ?? 0];
    });
  }

  function moveGroupCol(i: number, direction: -1 | 1): void {
    setGroupCols((prev) => moveInArray(prev, i, direction));
  }

  function addValueCol(i: number): void {
    setValueCols((prev) => (prev.includes(i) ? prev : [...prev, i]));
  }

  function removeValueCol(i: number): void {
    setValueCols((prev) => {
      const next = prev.filter((c) => c !== i);
      return next.length ? next : [firstContinuous(active, groupCols)];
    });
  }

  function moveValueCol(i: number, direction: -1 | 1): void {
    setValueCols((prev) => moveInArray(prev, i, direction));
  }

  function toggleStat(k: StatKey): void {
    setStatKeys((prev) => {
      const set = new Set(prev);
      if (set.has(k)) set.delete(k);
      else set.add(k);
      return STAT_KEYS.filter((key) => set.has(key));
    });
  }

  async function toReport(): Promise<void> {
    if (!active) return;
    if (queuePending("report")) return;
    if (!rows.length) {
      setReportBusy(false);
      setStatus(NO_ROWS);
      return;
    }
    setReportBusy(true);
    try {
      const headers = headerLabels();
      const records = rows.map((r) => {
        const cells = rowCells(r);
        const rec: Record<string, unknown> = {};
        headers.forEach((h, i) => {
          rec[h] = cells[i];
        });
        return rec;
      });
      const title = `${valueLabels.join(", ")} by ${groupLabels.join(" × ")} — ${active.name}`;
      const { report } = await reportEmit({
        kind: "stats_table",
        records,
        title,
        source_refs: [{ kind: "dataset", id: active.id, name: active.name }],
      });
      addReportWithProvenance(title, report, active.id);
      setStatus(`emitted ${title} (${rows.length} rows)`);
      rememberRun();
    } catch (e) {
      toast(`could not add to report — ${e instanceof Error ? e.message : "unknown error"}`, "danger");
    } finally {
      setReportBusy(false);
    }
  }

  useEffect(() => {
    if (queuedAction && !queuedAction.resolved && active?.id !== queuedAction.id) {
      pendingSeq.current++;
      setQueuedAction(null);
      setReportBusy(false);
      setStatus(`${queuedAction.kind} was skipped because the active dataset changed while loading`);
      return;
    }
    if (!queuedAction?.resolved) return;
    const requested = queuedAction;
    setQueuedAction(null);
    if (active !== requested.resolved || requested.key !== actionKey) {
      pendingSeq.current++;
      setReportBusy(false);
      setStatus(`${requested.kind} was skipped because the Tabulate setup changed or the dataset was replaced while loading`);
      return;
    }
    if (requested.kind === "export") exportDataset();
    else void toReport();
    // `actionKey` captures every control that changes the generated table.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits exportDataset/toReport/setStatus: they run from the render whose deps changed
  }, [active, actionKey, queuedAction]);

  return {
    hasData: !!active,
    previewNote: active?.pending && rowsAreSampled(active.pending)
      ? "Preview of a large worksheet: these numbers use a sampled subset. Export, Copy and Report load the full data first."
      : null,
    datasetId: active?.id ?? null,
    columns,
    groupCols,
    valueCols,
    statKeys,
    grandTotal,
    setGrandTotal,
    addGroupCol,
    removeGroupCol,
    moveGroupCol,
    addValueCol,
    removeValueCol,
    moveValueCol,
    toggleStat,
    rows,
    groupLabels,
    valueLabels,
    levelLabel,
    groupIsCategorical,
    exportDataset,
    exportDisabledReason: rows.length && !active?.pending ? commit.disabledReason : null,
    replacing: commit.replacing,
    toTSV,
    copyTSV,
    reportBusy,
    toReport,
    applyLayout: (layout) => {
      setGroupCols(layout.groupCols);
      setValueCols(layout.valueCols);
      setStatKeys(layout.statKeys);
      setGrandTotal(layout.grandTotal);
    },
    fromResult: seed !== undefined,
  };
}
