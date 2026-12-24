// Reflectometry workspace: what the plots show before any fit. The compiled request (the one a run sends) is
// evaluated at its current values by the server (`POST /evaluate`: the fit's own model and output builders, nothing
// varied), so every channel's model curve and every SLD profile, magnetic ones included, is the one a fit started
// here would begin from. With no data bound the model alone is drawn on the grid. While the model has problems or the
// server refuses it, the data points are shown alone. The reduced chi-squared of these values rides along as the
// STARTING model's; it is never a fit result.

import { useEffect, useRef, useState } from "react";

import { reflEvaluate, type ReflEvaluateResult } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import type { FitDataSettings, Weighting } from "../reflectivity/reflFitData";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import { setNamesOf, wantsWavelength, wsFitBody } from "./reflWsBody";
import type { QGrid } from "./reflWsSimulate";
import { fromFitResult, type WsCurve, type WsPlotInput } from "./reflWsPlots";
import { useReflDrag } from "./reflWsDragState";
import type { ReflWsRunPlan } from "./useReflWsRun";

/** While something is dragged the curves are asked for at most this often (a drag never goes quiet, so waiting for quiet would show nothing). */
const DRAG_EVERY_MS = 110;

/** The model alone on the grid: one channel with no data (r and dr are placeholders the evaluation never reads for the curve). */
function gridBody(plan: ReflWsRunPlan, grid: QGrid, signal: AbortSignal) {
  const n = Math.max(2, Math.min(grid.nPoints, 2000));
  const q = Array.from({ length: n }, (_, i) => grid.qMin + ((grid.qMax - grid.qMin) * i) / (n - 1));
  const channel = { q, r: q.map(() => 1), dr: q.map(() => 1), label: "Model", ...(grid.resolution > 0 ? { resolution: grid.resolution } : {}) };
  return reflEvaluate(wsFitBody({ ...plan.request, channels: [] }, [{ channel }], "dr"), signal);
}

/** What the evaluation answers, drawn like a fit's curves without its residuals, and the starting model's reduced chi-squared. */
function previewOf(res: ReflEvaluateResult, withChi: boolean): WsPlotInput {
  // With data bound the residuals are the fit's own (R fit - R) / dR of the table's values; the model alone has none.
  const input = fromFitResult(withChi ? res : { ...res, curves: res.curves.map((c) => ({ ...c, residual: [] })) });
  return {
    ...input,
    ...(withChi ? {} : { curves: input.curves.map(({ residual: _drop, ...c }) => c), modelOnly: true }),
    preview: true,
    startingReducedChi2: withChi && res.weighting === "dr" ? res.reduced_chi2 : null,
  };
}

export function useReflWsPreview(args: {
  plan: ReflWsRunPlan | null;
  weighting: Weighting;
  datasets: Dataset[];
  resolve: (id: string) => Promise<Dataset | undefined>;
  /** With no data bound, the model alone is drawn on this grid. */
  grid: QGrid;
}): WsPlotInput | null {
  const { plan, weighting, datasets, resolve, grid } = args;
  const [out, setOut] = useState<WsPlotInput | null>(null);
  // What the effect reads; it re-runs only on `key` and `boundNow`.
  const live = useRef({ plan, weighting, grid, datasets, resolve });
  live.current = { plan, weighting, grid, datasets, resolve };
  const lastAsk = useRef(0);
  const asked = useRef(0);
  const noData = plan !== null && plan.bindings.length === 0;
  const settings: FitDataSettings | undefined = plan?.settings;
  // The bound data sets themselves: leaving out rows or correcting a column changes the points and the chi-squared.
  const bound = datasets.filter((d) => plan?.bindings.some((b) => b.datasetId === d.id));
  const boundRef = useRef(bound);
  if (bound.length !== boundRef.current.length || bound.some((d, i) => d !== boundRef.current[i])) boundRef.current = bound;
  const boundNow = boundRef.current;
  const key = plan ? JSON.stringify([plan.request, plan.bindings, settings, weighting, plan.blocked ?? null, noData ? grid : null]) : "";

  useEffect(() => {
    const { plan, weighting, grid } = live.current;
    const noData = plan !== null && plan.bindings.length === 0;
    if (!plan) {
      setOut(null);
      return;
    }
    const ctl = new AbortController();
    // The one switch for "this answer is still the latest": a superseded request is aborted, and a late answer is dropped.
    // While dragging, an answer in flight is let finish (a newer key does not cancel it) and only the newest answer is drawn.
    let mine = 0;
    const current = (): boolean => !ctl.signal.aborted && mine === asked.current;
    const dragging = useReflDrag.getState().active;
    const wait = dragging ? Math.max(0, DRAG_EVERY_MS - (Date.now() - lastAsk.current)) : 250;
    const timer = setTimeout(() => {
      lastAsk.current = Date.now();
      mine = ++asked.current;
      void (async () => {
        try {
          if (noData) {
            if (plan.blocked || grid.qMax <= grid.qMin) return void setOut(null);
            const res = await gridBody(plan, grid, ctl.signal);
            if (current()) setOut(previewOf(res, false));
            return;
          }
          const { datasets: ds, resolve: res } = live.current;
          const prepared = await prepareRunChannels(plan.bindings, ds, res, plan.settings, weighting, wantsWavelength(plan.request), setNamesOf(plan.request));
          if (!current()) return;
          // The data points alone: the model has problems, or the server will not describe it.
          const dataOnly = (why: string): WsPlotInput => {
            const curves: WsCurve[] = prepared.built.map((b, i) => {
              const spin = plan.bindings[i].spin === "none" ? null : plan.bindings[i].spin;
              const saved = prepared.saved[i];
              return {
                label: `${setNamesOf(plan.request)[i] ?? saved.datasetName} · ${saved.rLabel || "R"}${spin ? ` (${spin})` : ""}`,
                spin,
                set: plan.request.channels?.[i]?.stack ?? "S1",
                q: b.channel.q,
                r: b.channel.r,
                dr: b.channel.dr ?? null,
                model: b.channel.q.map(() => null),
              };
            });
            return { curves, weighting, preview: true, notDrawn: why, rBands: [], sldBands: [], sld: [], startingReducedChi2: null };
          };
          if (plan.blocked) return void setOut(dataOnly(plan.blocked));
          try {
            const answer = await reflEvaluate(wsFitBody(plan.request, prepared.built, weighting), ctl.signal);
            if (current()) setOut(previewOf(answer, true));
          } catch (e) {
            if (e instanceof DOMException && e.name === "AbortError") return;
            if (current()) setOut(dataOnly(e instanceof Error && e.message ? e.message : "the server could not work it out"));
          }
        } catch {
          if (current()) setOut(null);
        }
      })();
    }, wait);
    return () => {
      if (!useReflDrag.getState().active) ctl.abort();
      clearTimeout(timer);
    };
  }, [key, boundNow]);
  return out;
}
