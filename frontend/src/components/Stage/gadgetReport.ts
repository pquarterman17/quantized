import { maxOf, minOf } from "../../lib/arrayExtent";
import { reportEmit, type IntegrateResponse } from "../../lib/api";
import { fmtNum } from "../../lib/format";
import type { CalcResult, Dataset } from "../../lib/types";
import { addReportWithProvenance } from "../../store/addReportWithProvenance";
import { gadgetCurve, type GadgetMode } from "../../lib/quickfit";
import { unitOfColumn } from "../../lib/gadgetMeasure";

/** The plot view the gadget curve is picked from (the same fields `gadgetCurve` reads). */
export type GadgetView = Parameters<typeof gadgetCurve>[1];

/** The axis units of the curve the gadget ran on (the plotted curve, on its own x), blank ones left out. */
export function gadgetAxisUnits(active: Dataset, view: GadgetView): { xUnit?: string; yUnit?: string } {
  const curve = gadgetCurve(active, view);
  if (!curve) return {};
  const xUnit = unitOfColumn(active, curve.xKey).trim();
  const yUnit = unitOfColumn(active, curve.xKey, curve.yKey).trim();
  return { ...(xUnit ? { xUnit } : {}), ...(yUnit ? { yUnit } : {}) };
}

interface GadgetReportInput {
  active: Dataset;
  roi: [number, number];
  mode: GadgetMode;
  model: string;
  fitResult: CalcResult | null;
  integrateResult: IntegrateResponse | null;
  statsResult: CalcResult | null;
  view: GadgetView;
}

const STATS_COLUMNS = ["N", "mean", "std", "min", "max"] as const;

export async function addGadgetReport(input: GadgetReportInput): Promise<void> {
  const { active, roi, mode, model, fitResult, integrateResult, statsResult, view } = input;
  const units = gadgetAxisUnits(active, view);
  const caption = `region ${fmtNum(minOf(roi))}–${fmtNum(maxOf(roi))}${units.xUnit ? ` ${units.xUnit}` : ""}${units.yUnit ? `, y in ${units.yUnit}` : ""}`;
  const source_refs = [{ kind: "dataset", id: active.id, name: active.name }];
  if (mode === "fit" && fitResult) {
    const params = (fitResult.params as number[] | undefined) ?? [];
    const title = `${model} quick-fit — ${active.name}`;
    const { report } = await reportEmit({
      kind: "curve_fit",
      result: fitResult as Record<string, unknown>,
      param_names: params.map((_, index) => `p${index}`),
      model_name: model,
      title,
      caption,
      source_refs,
    });
    addReportWithProvenance(title, report, active.id);
  } else if (mode === "integrate" && integrateResult) {
    const title = `Integrate — ${active.name}`;
    const { report } = await reportEmit({
      kind: "integrate",
      result: { ...(integrateResult as unknown as Record<string, unknown>), ...units },
      title,
      caption,
      source_refs,
    });
    addReportWithProvenance(title, report, active.id);
  } else if (mode === "stats" && statsResult) {
    const title = `Stats — ${active.name}`;
    const { report } = await reportEmit({
      kind: "stats_table",
      records: [Object.fromEntries(STATS_COLUMNS.map((c) => [c, (statsResult as Record<string, unknown>)[c]]))],
      columns: [...STATS_COLUMNS],
      title,
      caption,
      source_refs,
    });
    addReportWithProvenance(title, report, active.id);
  }
}
