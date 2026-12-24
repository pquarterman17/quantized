// Hysteresis workshop — state hook. Runs the M-H loop analysis on the active
// dataset (H = the PLOTTED X, M = the primary plotted Y — audit P1 #1) via
// /api/magnetometry and surfaces the result/busy/error. Also offers a one-click
// linear-background subtract (the paramagnetic/diamagnetic high-field slope)
// that writes a corrected M-H dataset to the library. Re-runs analysis whenever
// the active dataset OR the plotted channels change.

import { useEffect, useState } from "react";

import { dropGapRows, restoreGapRows } from "../../../lib/api/finitePairs";
import { hysteresisAnalysis, hysteresisLoops, subtractHysteresisBackground, type HysteresisLoopsResponse } from "../../../lib/api/magnetometry";
import { hysteresisHeld } from "./hysteresisHeld";
import { analysisSeries, resolveAnalysisInputs, ROW_POLICY } from "../../../lib/analysisInputs";
import { fitRangeText, fitRangeRecord, fitRangeRefusal, fitRangeSet } from "../../../lib/analysisRangeRule";
import { analysisSubsetRows, placeOnSourceRows } from "../../../lib/rangeColumnWrite";
import { analysisView } from "../../../lib/rowstate";
import { loopBranchRefusal } from "../../../lib/loopBranches";
import { fitYRefusal } from "../../../lib/fitselection";
import { plottedYKey } from "../../../lib/fitselectionActions";
import { ownXKey } from "../../../lib/perSeriesX";
import { detectMagXKind, magXAxis, stampXIdentity } from "../../../lib/magDataKind";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { CalcResult, Dataset, DataStruct } from "../../../lib/types";
import { selectionItemForTool, useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useSeedRecordedRange } from "../analysisselection/useSeedRecordedRange";
import { useReopenSeed } from "../resultcommit/useReopenSession";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import { magChannelsExtra } from "../magtools/magReopen";
import type { LoopFigureInput } from "./hysteresisReport";
import { carryHysteresisErrors } from "./hysteresisBgErrors";
import { useLatestRun } from "../workbench/useLatestRun";
import { liveCurveRows } from "../../../store/curveRowsLive";
import { EXTENSION } from "../../../lib/nameTail";

export type HysteresisInputs = { ok: true; h: number[]; m: number[]; yKey: number } | { ok: false; reason: string };

/** H = plotted X, M = primary plotted Y, resolved through the shared input
 *  contract (lib/analysisInputs). Policy: the analysis view (excluded and
 *  filtered rows dropped, #50/#53, so a masked outlier doesn't skew Hc/Mr/Ms),
 *  narrowed by the reviewed selection's rows and X range when one is given.
 *  `yKey` labels the corrected dataset the background-subtract writes. An
 *  explicit selection with no usable response fails closed (`reason`):
 *  silently choosing column zero would analyze data the user did not review. */
export function hysteresisInputs(
  ds: Dataset,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
  selection?: AnalysisSelectionItem | null,
): HysteresisInputs {
  const yKey = plottedYKey(ds, xKey, yKeys, seriesOrder);
  if (yKey === null) return { ok: false, reason: NO_RESPONSE };
  const refusal = fitYRefusal(ds, yKey);
  if (refusal) return { ok: false, reason: refusal };
  const inputs = resolveAnalysisInputs({
    datasets: [ds], activeId: ds.id, selection, xKey: ownXKey(ds, xKey, yKey), yKeys: [yKey],
    policy: selection ? ROW_POLICY.selection : ROW_POLICY.analysisView, curveRows: liveCurveRows(),
  });
  if (!inputs.ok) return { ok: false, reason: inputs.code === "no-response" ? NO_RESPONSE : inputs.reason };
  const { x, y } = analysisSeries(inputs);
  // A chosen range is refused (never widened) when it leaves too few points or only one branch of the loop.
  if (selection && fitRangeSet(selection)) {
    const pairs = dropGapRows(x, y);
    const why = fitRangeRefusal(selection, ds.data.time.length, { points: pairs.x.length, free: MIN_LOOP_POINTS, need: "points" }, "hysteresis range")
      ?? loopBranchRefusal(pairs.x, "hysteresis range");
    if (why) return { ok: false, reason: why };
  }
  return { ok: true, h: x, m: y, yKey };
}

const NO_RESPONSE = "No response column is available to analyze.";

/** Fewest field/moment pairs the backend accepts (calc/magnetometry.py). */
const MIN_LOOP_POINTS = 20;

const HYSTERESIS_BG_PRODUCER = { id: "hysteresis-background", label: "Hysteresis background", version: 2 } as const;

export interface HysteresisState {
  active: Dataset | null;
  result: CalcResult | null;
  /** Units of the analysed H (plotted X) and M (primary plotted Y), for the
   *  parameter table: Hc/SFD are in `h`, Mr/Ms in `m`. Blank when undeclared. */
  units: { h: string; m: string };
  busy: boolean;
  /** Set when gap rows were excluded from the analysis — silently dropping
   *  measured rows is exactly the kind of quiet change the user must be told
   *  about, the same notice the magnetometry Background tab gives. */
  warning: string | null;
  error: string | null;
  bgBusy: boolean;
  /** `force` subtracts although the loop is still open at the field ends (the tails the background reads). */
  subtractBackground: (force?: boolean) => Promise<void>;
  /** Set when the worksheet holds several loops: one analysis per loop, never one branch pair across loops. */
  loops: LoopsState | null;
  /** Remove each loop's own linear background before analysing the loops. */
  loopBackground: boolean;
  setLoopBackground: (on: boolean) => void;
  /** The loop the result was computed from, for the report's figure; null with no result. */
  loop: LoopFigureInput | null;
  /** The reviewed range in words (blank: the whole worksheet). */
  rangeText: string;
  /** Set when a background subtraction was refused because the loop is open at the field ends. */
  openTails: string | null;
}

export interface LoopsState extends HysteresisLoopsResponse {
  /** Unit of each held column, by name. */
  units: Record<string, string>;
  hUnit: string;
  mUnit: string;
  /** The finite (field, moment) pairs the loops' `start` / `stop` rows index, and the names of their channels. */
  h: number[];
  m: number[];
  fieldName: string;
  momentName: string;
}

export function useHysteresis(): HysteresisState {
  const fallbackActive = useActiveDataset();
  const analysisSelection = useToolAnalysisSelection("hysteresis");
  const selected = analysisSelection?.items[0] ?? null;
  const seed = useReopenSeed("hysteresis-background", selected?.datasetId ?? fallbackActive?.id)?.settings;
  useSeedRecordedRange("hysteresis", selected?.datasetId, seed?.fitRange as { x?: unknown; rows?: unknown } | undefined, analysisSelection);
  const datasets = useApp((s) => s.datasets);
  // An explicit reviewed source that disappeared is missing, not permission
  // to analyze whichever unrelated worksheet happens to be active now.
  const active = selected
    ? datasets.find((dataset) => dataset.id === selected.datasetId) ?? null
    : fallbackActive;
  const liveXKey = useApp((s) => s.xKey);
  const liveYKeys = useApp((s) => s.yKeys);
  const xKey = selected?.xKey ?? liveXKey;
  const yKeys = selected?.yKeys ?? liveYKeys;
  const seriesOrder = useApp((s) => s.seriesOrder);
  const [result, setResult] = useState<CalcResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const [loops, setLoops] = useState<LoopsState | null>(null);
  const [loop, setLoop] = useState<LoopFigureInput | null>(null);
  const [loopBackground, setLoopBackground] = useState(false);
  const [openTails, setOpenTails] = useState<string | null>(null);
  const plottedY = active ? plottedYKey(active, xKey, yKeys, seriesOrder) : null;
  const units = active
    ? {
        // H is the plotted Y's OWN X (R2 in T1,R1,T2,R2 reads T2), as in the analysis.
        h: magXAxis(active.data, plottedY === null ? xKey : ownXKey(active, xKey, plottedY)).unit,
        m: active.data.units[plottedY ?? 0] ?? "",
      }
    : { h: "", m: "" };

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setLoop(null);
    setLoops(null);
    setOpenTails(null);
    setError(null);
    setWarning(null);
    if (!active) return;
    setBusy(true);
    const activeId = active.id;
    void (async () => {
      try {
        // #38 deferred edge: auto-analysis must never run on the small
        // preview — resolve the active dataset's full data first.
        const ds = await useApp.getState().resolveDataset(activeId);
        if (cancelled || !ds) return;
        const input = hysteresisInputs(ds, xKey, yKeys, seriesOrder, selected);
        if (!input.ok) throw new Error(input.reason);
        // `h` is read against the Y's OWN X, so that is the axis to validate.
        const axis = magXAxis(ds.data, ownXKey(ds, xKey, input.yKey));
        const kind = detectMagXKind(axis.label, axis.unit);
        if (kind.kind !== "field") {
          throw new Error(`The selected X axis is not a declared magnetic field (${kind.reason}).`);
        }
        const { h, m } = input;
        // A measured loop's gaps are NaN, `JSON.stringify` writes them as
        // `null`, and `list[float]` rejects each one — so this effect, which
        // fires automatically on dataset activation, 422'd on any gapped loop
        // before it could show anything (BUG-021 finding 2). The resolver is a
        // shared primitive and deliberately keeps gap rows (they are data);
        // the filtering belongs at the request boundary.
        const pairs = dropGapRows(h, m);
        // Same floor as the backend (calc/magnetometry.py), checked here so a
        // too-short loop gets a plain explanation instead of a 422 round trip.
        if (pairs.x.length < MIN_LOOP_POINTS) {
          throw new Error(`This loop has ${pairs.x.length} usable points; hysteresis analysis needs at least ${MIN_LOOP_POINTS}.`);
        }
        // One worksheet may hold several loops (a held temperature that steps, repeated sweeps): ask first,
        // so the branches of different loops are never paired.
        const held = hysteresisHeld(ds, xKey, input.yKey, selected, pairs.keep);
        const heldBody = held.map(({ name, values }) => ({ name, values }));
        const found = await hysteresisLoops({ h: pairs.x, m: pairs.y, held: heldBody, analyse: false });
        if (cancelled) return;
        if (found.loops.length > 1) {
          const table = await hysteresisLoops({ h: pairs.x, m: pairs.y, held: heldBody, subtract_background: loopBackground, field_unit: axis.unit });
          if (cancelled) return;
          setLoops({ ...table, units: Object.fromEntries(held.map((c) => [c.name, c.unit])), hUnit: axis.unit, mUnit: ds.data.units[input.yKey] ?? "", h: pairs.x, m: pairs.y, fieldName: axis.label, momentName: ds.data.labels[input.yKey] ?? "Moment" });
          if (!pairs.complete) setWarning(`${pairs.n - pairs.keep.length} of ${pairs.n} rows are gaps; they were excluded from this analysis.`);
          return;
        }
        const r = await hysteresisAnalysis({ h: pairs.x, m: pairs.y, field_unit: axis.unit });
        if (cancelled) return;
        if (!pairs.complete) {
          setWarning(
            `${pairs.n - pairs.keep.length} of ${pairs.n} rows are gaps; they were excluded from this analysis.`,
          );
        }
        setResult(r);
        setLoop({ h: pairs.x, m: pairs.y, fieldName: axis.label, momentName: ds.data.labels[input.yKey] ?? "Moment", hUnit: axis.unit, mUnit: ds.data.units[input.yKey] ?? "" });
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "analysis failed");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, xKey, yKeys, seriesOrder, selected, loopBackground]);

  // Remove the linear dia/paramagnetic background fit to the high-field tails
  // and vertically centre the loop (per-tail slope + saturation-midpoint offset,
  // so no vertical shift remains). Writes an "(bg-sub)" dataset, never mutates.
  const beginSubtract = useLatestRun(active?.id);
  async function subtractBackground(force = false): Promise<void> {
    if (!active) return;
    const sourceId = active.id;
    const current = beginSubtract();
    const startApp = useApp.getState();
    const startSelectionState = useAnalysisSelection.getState();
    const startSelection = selectionItemForTool("hysteresis", sourceId);
    const startXKey = startSelection?.xKey ?? startApp.xKey;
    const startYKeys = startSelection?.yKeys ?? startApp.yKeys;
    const startSeriesOrder = startApp.seriesOrder;
    const inputSignature = JSON.stringify({
      sourceId,
      activeId: startApp.activeId,
      reviewedTargetId: toolSelectionOf(startSelectionState, "hysteresis")?.items[0]?.datasetId ?? null,
      xKey: startXKey,
      yKeys: startYKeys,
      seriesOrder: startSeriesOrder,
      rowIds: startSelection?.rowIds ?? null,
      range: startSelection?.range ?? null,
      rowRange: startSelection?.rowRange ?? null,
    });
    setBgBusy(true);
    setError(null);
    setWarning(null);
    setOpenTails(null);
    // Another dataset may be up by the time this answers: then the panel's error
    // and "Subtract anyway" are not this run's, and the reason goes to the status line.
    const fail = (reason: string) => {
      if (current()) setError(reason);
      else useApp.getState().setStatus(`background subtraction of "${active.name}" was not applied: ${reason}`, "danger");
    };
    try {
      // #38 deferred edge: resolve the active dataset's full data first.
      const ds = await startApp.resolveDataset(sourceId);
      if (!ds) return;
      const liveApp = useApp.getState();
      const liveSelectionState = useAnalysisSelection.getState();
      const liveSelection = selectionItemForTool("hysteresis", sourceId);
      const liveTargetId = toolSelectionOf(liveSelectionState, "hysteresis")?.items[0]?.datasetId ?? null;
      const liveSignature = JSON.stringify({
        sourceId,
        activeId: liveApp.activeId,
        reviewedTargetId: liveTargetId,
        xKey: liveSelection?.xKey ?? liveApp.xKey,
        yKeys: liveSelection?.yKeys ?? liveApp.yKeys,
        seriesOrder: liveApp.seriesOrder,
        rowIds: liveSelection?.rowIds ?? null,
        range: liveSelection?.range ?? null,
        rowRange: liveSelection?.rowRange ?? null,
      });
      if (inputSignature !== liveSignature) {
        setError("The hysteresis inputs changed while the worksheet was loading; review them and run background subtraction again.");
        return;
      }
      const currentXKey = startXKey;
      // A chosen range: the background is estimated on the subset's rows only (refused with its reason when
      // they cannot hold it), and the corrected column is written on those source rows, blank elsewhere.
      const ranged = fitRangeSet(startSelection) ? startSelection : null;
      const input = hysteresisInputs(ds, currentXKey, startYKeys, startSeriesOrder, ranged);
      if (!input.ok) {
        setError(input.reason);
        return;
      }
      const { h, m, yKey } = input;
      const ownKey = ownXKey(ds, currentXKey, yKey); // `h` is the Y's OWN X
      const axis = magXAxis(ds.data, ownKey);
      const kind = detectMagXKind(axis.label, axis.unit);
      if (kind.kind !== "field") {
        setError(`The selected X axis is not a declared magnetic field (${kind.reason}).`);
        return;
      }
      // Gaps out of the request, gaps back in on the SAME rows — so `time: h`
      // (the full original x) still lines up with `corrected`.
      const pairs = dropGapRows(h, m);
      if (pairs.keep.length < 2) {
        setError(
          `Only ${pairs.keep.length} of ${pairs.n} rows have both a finite field and a finite moment — not enough to fit a background.`,
        );
        return;
      }
      if (!pairs.complete) {
        setWarning(
          `${pairs.n - pairs.keep.length} of ${pairs.n} rows are gaps; they were excluded from the fit and stay gaps in the result.`,
        );
      }
      const res = await subtractHysteresisBackground({ h: pairs.x, m: pairs.y });
      // A background read from tails where the two branches have not merged removes real moment:
      // refused unless the user says go on (the button then offers "Subtract anyway").
      if (res.tails_open && !force) {
        const open = res.tail_message ?? "The loop is still open at the field ends.";
        if (current()) setOpenTails(open);
        else fail(open);
        return;
      }
      if (ranged && res.slope === 0 && res.offset === 0) {
        fail("The hysteresis range holds no high-field tail to estimate the background from: widen it to include the field ends.");
        return;
      }
      let time = h;
      let column: number[] = restoreGapRows(res.corrected, pairs);
      if (ranged) {
        const whole = hysteresisInputs(ds, currentXKey, startYKeys, startSeriesOrder);
        if (!whole.ok) { fail(whole.reason); return; }
        const rows = analysisSubsetRows(ds, { ...ranged, xKey: ownKey });
        const placed = placeOnSourceRows(ds.data.time.length, rows, column);
        const view = analysisView(ds).rowIds ?? ds.data.time.map((_v, i) => i);
        time = whole.h;
        column = view.map((row) => placed[row]);
      }
      const base: DataStruct = {
        ...ds.data,
        time,
        values: column.map((v) => [v]),
        labels: [ds.data.labels[yKey] ?? "Moment"],
        units: [ds.data.units[yKey] ?? ""],
        // `time` is the PLOTTED x, which may be a channel: describe it, not
        // the source's own time column (the MagTools path does the same).
        metadata: stampXIdentity(
          { ...ds.data.metadata, hysteresis_bg_subtracted: true },
          ds.data,
          ownKey,
        ),
      };
      // The source's bound error columns ride along on the same rows (a shift leaves them unchanged).
      const { data, errorRoles, note } = carryHysteresisErrors(ds, ownKey, yKey, base);
      const stem = ds.name.replace(EXTENSION, "");
      // The result is its own worksheet, so it is added even after a switch,
      // beside the source and without pulling the user back to it.
      const away = useApp.getState().activeId !== sourceId;
      // One undo step with its Library result; the same subtraction of the same
      // loop adds nothing; the output goes out of date when the source changes.
      const outcome = commitComputedOutput({
        producer: HYSTERESIS_BG_PRODUCER,
        sources: [{ id: ds.id, computedOn: analysisDataFingerprint(ds) }],
        settings: { xKey: ownKey, yKey, ...(ranged ? { fitRange: fitRangeRecord(ranged) } : {}) },
        // Unkeyed: the channels "Open in Hysteresis" plots again (the Y's own X, as the settings record it).
        reopenExtra: magChannelsExtra(ds, ownKey, yKey),
        xKey: ownKey, // the X the loop was read against (C9)
        name: `${stem} (bg-sub)`,
        data,
        errorRoles,
        quiet: away,
        status: (away ? `added "${stem} (bg-sub)" from "${ds.name}": ` : "") + (res.slope === 0 && res.offset === 0
          ? "no high-field background found (too few tail points)"
          : `removed background (slope ${res.slope.toExponential(2)}` +
              `, offset ${res.offset.toExponential(2)}) + centered loop`) + (note ? `; ${note}` : "")
          + (res.tails_open ? "; WARNING: the loop was still open at the field ends, so this background is not reliable" : ""),
      });
      if (outcome.kind === "refused" && current()) setError(outcome.reason); // the status line has it too
    } catch (e) {
      fail(e instanceof Error ? e.message : "background subtraction failed");
    } finally {
      setBgBusy(false);
    }
  }

  const rangeText = `Range: ${fitRangeText(selected) ?? "the whole worksheet (excluded and filtered rows are left out)"}.`;
  return { active, result, loop: result ? loop : null, rangeText, units, busy, warning, error, bgBusy, subtractBackground, loops, loopBackground, setLoopBackground, openTails };
}
