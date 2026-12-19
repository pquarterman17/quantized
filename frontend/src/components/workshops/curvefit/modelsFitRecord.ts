// What a piecewise / convolution / ODE fit leaves in the project besides its curve: the durable record
// (lib/fitCurveRecord.ts) with the fitted parameters and the recipe that draws the same curve smooth on reopen.

import type { ModelsRun, ModelsSettings } from "./useModelsFit";
import type { CurveRecipe, FitCurveRecordInput } from "../../../lib/fitCurveRecord";
import type { Dataset, FitOverlay } from "../../../lib/types";

const finiteList = (v: (number | null)[]): v is number[] => v.length > 0 && v.every((n) => n !== null && Number.isFinite(n));

/** The record input for `run`, or null when the fit has nothing a reopened project could redraw (a fit that did not converge to finite parameters). */
export function modelsFitRecordInput(
  ds: Dataset, overlay: FitOverlay, run: ModelsRun, settings: ModelsSettings, modelName: string,
): FitCurveRecordInput | null {
  const base = { dataset: ds, yKey: overlay.binding.yKey, xKey: overlay.binding.xKey, rows: overlay.y };
  if (run.kind === "piecewise") {
    const r = run.result;
    return {
      ...base, label: "Piecewise", recipe: { kind: "piecewise" },
      parameters: [
        ...r.breakpoints.map((b, i) => ({ name: `Breakpoint ${i + 1}`, value: b.value, error: b.se })),
        ...r.slopes.map((s, i) => ({ name: `Slope ${i + 1}`, value: s.slope, error: s.se })),
        { name: "Intercept", value: r.intercept, error: r.interceptSe },
      ],
    };
  }
  if (run.kind === "ode") {
    const r = run.result;
    if (!finiteList(r.params)) return null;
    const recipe: CurveRecipe = { kind: "ode", model: settings.odeModel, observe: settings.odeModel === "sequential" ? settings.observe : null, params: r.params };
    return { ...base, label: `ODE ${settings.odeModel}`, recipe, parameters: r.paramNames.map((name, i) => ({ name, value: r.params[i] ?? null, error: r.errors[i] ?? null })), warnings: r.success ? [] : [r.message] };
  }
  const r = run.result;
  const own = r.fitSigma ? r.params.slice(0, -1) : r.params;
  if (!finiteList(own)) return null;
  const col = settings.resCol === "" ? null : Number(settings.resCol);
  const recipe: CurveRecipe = { kind: "convolution", model: modelName, params: own, sigma: r.instrumentSigma ?? null, resCol: col };
  return {
    ...base, label: `Convolution ${modelName}`, recipe,
    parameters: r.paramNames.map((name, i) => ({ name, value: r.params[i] ?? null, error: r.errors[i] ?? null })),
    warnings: r.success ? [] : [r.message],
  };
}
