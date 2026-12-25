// The Transition tab's state: pick a method, run it over the plotted M(T), mark the result on
// the plot and send the table to the Library. The maths is on the backend (calc.transition_*);
// this holds the choices, the stale flag, and the three outputs a figure and a table need.

import { useRef, useState } from "react";

import { analysisSeries, ROW_POLICY } from "../../../lib/analysisInputs";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import {
  magneticTransitionTemperature, type TransitionMethod, type TransitionResponse,
} from "../../../lib/api/magneticTransition";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { applyTransitionMarks } from "../../../store/transitionMarksApply";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useRunStamp } from "../workbench/useRunStamp";
import { seedChoice, seedNumber, useReopenSeed } from "../resultcommit/useReopenSession";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { transitionReportSource } from "./transitionReport";
import { magColumns, resolveMagInputs } from "./magInputs";
import { magChannelsExtra } from "./magReopen";
import { currentRequestDataset, requestView, resolveCurrentRequest, resolvedSourceStillCurrent } from "./useMagTools";
import {
  TRANSITION_PRODUCER, transitionCurves, transitionMarks, transitionProblem, transitionTable,
} from "./transitionData";
import { EXTENSION } from "../../../lib/nameTail";

export type MethodChoice = "auto" | Exclude<TransitionMethod, "auto">;
export const ALL_METHODS: Exclude<TransitionMethod, "auto">[] = ["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"];

export function useTransition() {
  const active = useActiveDataset();
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const datasets = useApp((s) => s.datasets);
  const yKey = active ? magColumns(active, xKey, yKeys, seriesOrder).yKey : 0;
  // "Open in Transition": a saved result starts from its recorded method, comparison and window (read once, only on its source).
  const seed = useReopenSeed(TRANSITION_PRODUCER.id, active?.id, true)?.settings;
  const [choice, setChoice] = useState<MethodChoice>(() => seedChoice(seed?.["choice"], ["auto", ...ALL_METHODS], "auto"));
  const [compare, setCompare] = useState(() => seed?.["compare"] === true);
  const [autoWindow, setAutoWindow] = useState(() => seed?.["autoWindow"] !== false);
  const [window, setWindow] = useState(() => seedNumber(seed?.["window"], 5));
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [out, setOut] = useState<{ res: TransitionResponse | null; owner: string | null; error: string | null; series?: { t: number[]; v: number[] } }>({ res: null, owner: null, error: null });
  const [status, setStatus] = useState<string | null>(null);

  const methods: TransitionMethod[] = compare ? [...ALL_METHODS] : [choice];
  const win = autoWindow ? null : window;
  const problem = !autoWindow && !(window > 0) ? "Enter a smoothing window above zero, or choose it automatically."
    : transitionProblem(active, xKey, yKey);
  const liveKey = JSON.stringify([datasetInputsToken(datasets.find((d) => d.id === out.owner)), xKey, yKey, methods, win]);
  const stamp = useRunStamp(liveKey);
  const onOwner = !!active && out.owner === active.id;
  const stale = onOwner && out.res !== null && stamp.stale;
  const shown = onOwner ? out : { res: null, owner: null, error: null };

  async function run(): Promise<void> {
    if (!active || busyRef.current || problem) return;
    busyRef.current = true;
    setBusy(true);
    setStatus(null);
    stamp.record(null);
    const request = requestView(active.id, xKey, yKeys, seriesOrder);
    try {
      const dataset = await resolveCurrentRequest(request);
      if (!dataset) return;
      const inputs = resolveMagInputs(dataset, request.xKey, request.yKeys, request.seriesOrder, ROW_POLICY.analysisView);
      if (!inputs.ok) { setOut({ res: null, owner: dataset.id, error: inputs.reason }); return; }
      const s = analysisSeries(inputs);
      const temperature: number[] = [];
      const value: number[] = [];
      s.x.forEach((t, i) => { if (Number.isFinite(t) && Number.isFinite(s.y[i]!)) { temperature.push(t); value.push(s.y[i]!); } });
      const res = await magneticTransitionTemperature({ temperature, value, methods, window: win });
      if (!resolvedSourceStillCurrent(request, dataset.data)) return;
      stamp.record(JSON.stringify([datasetInputsToken(currentRequestDataset(dataset.id)), request.xKey, magColumns(dataset, request.xKey, request.yKeys, request.seriesOrder).yKey, methods, win]));
      setOut({ res, owner: dataset.id, error: null, series: { t: temperature, v: value } });
    } catch (e) {
      setOut({ res: null, owner: request.sourceId, error: e instanceof Error ? e.message : "The transition search failed." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** Draw the headline temperature of each branch (a line, its label and an error band) on the plot. */
  function markOnPlot(): void {
    if (!active || !shown.res || stale) return;
    const { lines, shades } = transitionMarks(shown.res, active.id);
    if (!lines.length) { setStatus("There is no temperature to mark: every method refused."); return; }
    applyTransitionMarks(active.id, lines, shades);
    setStatus(`Marked ${lines.length} transition${lines.length > 1 ? "s" : ""} on the graph. Undo removes them.`);
  }

  function commit(kind: "table" | "curves"): void {
    if (!active || !shown.res || stale) return;
    const file = active.name;
    const yLabel = active.data.labels[yKey] ?? "M";
    const curves = kind === "table" ? null : transitionCurves(shown.res, yLabel, active.data.units[yKey] ?? "");
    const data = kind === "table" ? transitionTable(shown.res, file) : curves?.data;
    if (!data) return;
    const name = `${file.replace(EXTENSION, "")} (${kind === "table" ? "transition table" : "smoothed M and dM/dT"})`;
    const outcome = commitComputedOutput({
      producer: { ...TRANSITION_PRODUCER, id: kind === "table" ? TRANSITION_PRODUCER.id : `${TRANSITION_PRODUCER.id}-curve` },
      sources: [{ id: active.id, computedOn: analysisDataFingerprint(active) }],
      settings: { choice, compare, autoWindow, window, methods, kind }, name, data, quiet: true,
      ...(curves && shown.res.branches.length > 1 ? { patch: { columnDesignations: curves.columnDesignations } } : {}),
      reopenExtra: magChannelsExtra(active, magColumns(active, xKey, yKeys, seriesOrder).xKey, yKey),
      xKey: magColumns(active, xKey, yKeys, seriesOrder).xKey,
      status: `added the worksheet "${name}" to the Library (Undo removes)`,
    });
    setStatus(outcome.kind === "refused" ? outcome.reason : `Added "${name}" to the Library.`);
  }

  return {
    active, yKey, problem, choice, setChoice, compare, setCompare, autoWindow, setAutoWindow, window, setWindow,
    reportSource: active && shown.res && shown.series && !stale ? (): WindowReportSource => transitionReportSource({
      sourceId: active.id, sourceName: active.name, response: active.data.labels[yKey] ?? "M", unit: active.data.units[yKey] ?? "",
      series: shown.series!, res: shown.res!,
      methodText: compare ? "Every method side by side." : `Method: ${choice === "auto" ? "suggested for this curve" : choice}.`,
      windowText: autoWindow ? "Smoothing window chosen from the noise and the point spacing." : `Smoothing window ± ${window} K.`,
    }) : null,
    busy, run, res: shown.res, error: shown.error, stale, status, markOnPlot, commit,
  };
}
