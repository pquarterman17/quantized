// Curve Fit — the panel's side of fit templates (moved out of
// CurveFitPanel.tsx at the component ceiling): the settings a "Save as
// template" captures from the panel as it is now, and how a chosen template is
// loaded back into it. Applying only LOADS settings; the user presses Fit.

import { autoStartRows, type FitParamRow } from "../../../lib/fitParams";
import type { FitTemplateSettings } from "../../../lib/fitTemplates";
import { planColumnFields } from "../../../lib/presetAdapter";
import type { Dataset, FitModel, WeightMode } from "../../../lib/types";
import { fitRangeRefusal, fitRangeText } from "../../../lib/analysisRangeRule";
import { useAnalysisSelection } from "../../../store/analysisSelection";

interface PanelSettings {
  active: Dataset | null;
  models: readonly FitModel[];
  modelName: string;
  setModelName: (name: string) => void;
  weightMode: WeightMode;
  setWeightMode: (mode: WeightMode) => void;
  manualKey: number | null;
  setManualKey: (key: number | null) => void;
  scaleErrors: boolean;
  setScaleErrors: (on: boolean) => void;
  paramRows: FitParamRow[];
  replaceParamRows: (rows: FitParamRow[]) => void;
}

/** What loading a template did: refused (nothing written), or applied with
 *  the fields it could not carry over named (never silently dropped). */
export type FitApplyResult = { ok: true; skipped: { field: string; reason: string }[] } | { ok: false; reason: string };

export interface FitTemplateBinding {
  /** The settings to save, as the panel holds them now. */
  current: FitTemplateSettings;
  /** Load a template into the panel. */
  apply: (t: FitTemplateSettings) => FitApplyResult;
}

export function useFitTemplateBinding(p: PanelSettings): FitTemplateBinding {
  const updateAnalysisItem = useAnalysisSelection((state) => state.updateItem);
  const selectionRange = useAnalysisSelection((state) =>
    state.toolId === "curvefit" ? (state.selection?.items[0]?.range ?? null) : null,
  );
  const selectionRows = useAnalysisSelection((state) =>
    state.toolId === "curvefit" ? (state.selection?.items[0]?.rowRange ?? null) : null,
  );
  const rows = selectionRows && selectionRows.was === undefined && selectionRows.refused === undefined && !selectionRange ? selectionRows : null;
  const { active } = p;
  const model = p.models.find((m) => m.name === p.modelName);
  const auto = new Set(autoStartRows(p.paramRows, model));
  const current: FitTemplateSettings = {
    version: rows ? (2 as const) : (1 as const),
    model: p.modelName,
    weight: p.weightMode,
    ...((p.weightMode === "manual" || p.weightMode === "direct") && p.manualKey != null && active
      ? { manualLabel: active.data.labels[p.manualKey] ?? "" }
      : {}),
    ...(p.weightMode !== "none" && !p.scaleErrors ? { scaleErrors: false as const } : {}),
    // A start the user did not choose is saved BLANK (auto): applied in the
    // panel or replayed as a pipeline step it is guessed from THAT data, not
    // frozen at this model's seeded default.
    // A HELD row with a blank start is fitted at the model default (parseFitParams'
    // blankStart), so that is what the template records: a held row cannot replay blank.
    rows: p.paramRows.map((r, i) => (auto.has(i) ? { ...r, start: "" } : r.fixed && r.start.trim() === "" ? { ...r, start: String(model?.p0[i] ?? 1) } : r)),
    // A template carries the X range (a row range is worksheet-specific and is not saved in it).
    ...(selectionRange ? { range: { lo: selectionRange.lo, hi: selectionRange.hi } } : {}),
    ...(rows ? { rowRange: { from: rows.from, to: rows.to } } : {}),
  };
  const apply = (t: FitTemplateSettings): FitApplyResult => {
    if (!p.models.some((m) => m.name === t.model)) {
      return { ok: false, reason: `it needs the model "${t.model}", which this build does not have` };
    }
    // A manual-error / weight column is stored by LABEL: one this sheet lacks
    // is skipped WITH its name (it used to silently become "none").
    const plan = planColumnFields({ columnFields: ["manualLabel"] }, t, active?.data.labels ?? []);
    const skipped = "skipped" in plan ? plan.skipped.map((s) => ({ ...s, reason: `${s.reason}, so no ${t.weight} weighting column is set: pick one` })) : [];
    p.setModelName(t.model);
    p.setWeightMode(t.weight);
    p.setScaleErrors(t.scaleErrors !== false);
    const manual = t.manualLabel !== undefined && active ? active.data.labels.indexOf(t.manualLabel) : -1;
    p.setManualKey(manual >= 0 ? manual : null);
    p.replaceParamRows(t.rows);
    // Applying a template is an explicit action, so it sets (or clears) the range. Its rows are worksheet rows: a sheet
    // that does not have them refuses the whole Apply (never a different subset, never all the data), as a fit would.
    if (t.rowRange && active) {
      const why = fitRangeRefusal({ rowRange: t.rowRange }, active.data.time.length);
      if (why) return { ok: false, reason: `its ${fitRangeText({ rowRange: t.rowRange })} do not fit this worksheet: ${why}` };
    }
    if (active) updateAnalysisItem(active.id, { range: t.range ? { ...t.range, source: "manual" } : null, rowRange: t.rowRange ? { ...t.rowRange } : null });
    return { ok: true, skipped };
  };
  return { current, apply };
}
