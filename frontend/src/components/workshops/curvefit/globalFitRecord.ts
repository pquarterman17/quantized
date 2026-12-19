// A global fit's per-series durable records (lib/fitCurveRecord.ts): each member keeps its own parameters (a shared one
// repeats the group's value) and the model that redraws its curve smooth on reopen. Nothing goes to `Dataset.fitSpec`
// (see the header of ./useGlobalFit for why).

import type { GlobalFitResult } from "../../../lib/api/globalFit";
import type { FitCurveRecordInput } from "../../../lib/fitCurveRecord";
import type { Dataset, FitOverlay } from "../../../lib/types";
import type { GlobalModel } from "./useGlobalFit";

export function globalFitRecordInputs(
  overlays: readonly FitOverlay[], datasets: readonly Dataset[], models: readonly GlobalModel[], fit: GlobalFitResult,
): FitCurveRecordInput[] {
  const out: FitCurveRecordInput[] = [];
  overlays.forEach((ov, i) => {
    const m = models[i];
    const ds = datasets.find((d) => d.id === ov.datasetId);
    if (!m || !ds) return;
    const idx = m.paramNames.map((n) => fit.paramNames.indexOf(n));
    const values = idx.map((j) => fit.params[i]?.[j] ?? null);
    const finite = values.length > 0 && values.every((v) => typeof v === "number" && Number.isFinite(v));
    if (!finite) return;
    const shared = new Set(fit.shared.map((g) => fit.paramNames[g.paramIdx] ?? g.name));
    out.push({
      dataset: ds, yKey: ov.binding.yKey, xKey: ov.binding.xKey, rows: ov.y, label: `Global ${m.name}`,
      recipe: { kind: "model", ...(m.equation ? { equation: m.equation } : { model: m.name }), params: values as number[] },
      parameters: m.paramNames.map((name, k) => ({
        name: shared.has(name) ? `${name} (shared)` : name, value: values[k] ?? null, error: fit.errors[i]?.[idx[k]!] ?? null,
      })),
      warnings: fit.warnings ?? [],
    });
  });
  return out;
}
