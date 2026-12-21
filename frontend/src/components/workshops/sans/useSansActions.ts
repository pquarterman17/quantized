// Small-angle scattering window — what takes a result out of the window: "Open as figure" (the
// worksheet plus an editable figure over it, opened) and "Add to report" (headline, table, settings,
// notes and the figure, in one report). View-less; the window's hook (useSans) owns the run.

import { useState } from "react";

import { buildFigureSpecFromDocument } from "../../../lib/figureSpec";
import type { FigureDocument } from "../../../lib/figureDocument";
import { dedupeWindowTitle } from "../../../lib/plotWindows";
import { attachSpecPreview } from "../../../lib/reportFigurePreview";
import { figureBlockFromSpec } from "../../../lib/reportBlocks";
import { nextFigureId } from "../../../store/figureLifecycle";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { addEditableFigure, datasetById, editableFigureNames, figureOver, reportRenderOptions } from "../../../store/sansFigureAccess";
import { lengthUnit } from "./sansInput";
import { sansFigureDocument } from "./sansFigure";
import { sansSheet } from "./sansOutput";
import { sansReportSheet } from "./sansReport";
import { guinierRows, modelRows, powerRows, type SansRow } from "./sansTable";
import { sansHeadline, smearingLine } from "./sansHeadline";
import { dqRange } from "./sansResolution";
import type { SansState } from "./useSans";

const REPORT_DPI = 300;

/** The table behind a result (null for a derived plot, which has no fitted quantities). */
export function sansRows(s: Pick<SansState, "run" | "qUnit" | "iUnit">): SansRow[] | null {
  const run = s.run;
  if (!run) return null;
  if (run.mode === "guinier") return guinierRows(run.res, s.qUnit, s.iUnit);
  if (run.mode === "power") return powerRows(run.res, s.qUnit, s.iUnit);
  if (run.mode === "model") return modelRows(run.res, s.qUnit, s.iUnit);
  return null;
}

function settingLines(s: SansState): string[] {
  const run = s.run!;
  const q = s.qUnit === "1/A" ? "Å⁻¹" : "nm⁻¹";
  const lines = [`Worksheet: ${s.active?.name ?? ""}. Q in ${q}${s.qUnitAssumed ? " (assumed: the column gave no unit)" : ""}.`];
  if (run.mode === "guinier") {
    lines.push(`Guinier form: ${run.res.form}. Range ${run.res.q_first.toPrecision(4)} to ${run.res.q_last.toPrecision(4)} ${q}, ${run.res.n_points} points, ${run.res.auto ? "chosen automatically" : "chosen by hand"}.`);
  } else if (run.mode === "power") {
    lines.push(`Power law over ${run.res.q_first.toPrecision(4)} to ${run.res.q_last.toPrecision(4)} ${q}, ${run.res.n_points} points. Background ${run.res.background_fitted ? "fitted" : "held"}${run.res.exponent_fixed ? ", exponent held" : ""}.`);
  } else if (run.mode === "model") {
    const r = run.res;
    lines.push(`Model: ${r.model}, ${r.n_points} points. Held: ${r.param_names.filter((_, k) => r.fixed[k]).join(", ") || "nothing"}.`);
  } else {
    lines.push(`Plot: ${run.res.name}.`);
  }
  if (run.mode === "power" || run.mode === "model") {
    lines.push(smearingLine(run.res.smearing ?? "none", run.data.slit, q, dqRange(run.data, run.res.used_indices)));
  }
  lines.push(`Errors: ${run.data.di ? "from the error column" : "none given; ± comes from the scatter of the points"}.`);
  if (s.iUnit === "") lines.push("The intensity column gave no unit, so none is stated.");
  return lines;
}

export function useSansActions(s: SansState) {
  const [busy, setBusy] = useState(false);
  const openEditableFigure = useApp((a) => a.openEditableFigure);
  const setStatus = useApp((a) => a.setStatus);

  /** The sheet and its editable figure (made once per result). Null when the sheet could not be added. */
  function ensureFigure(): { doc: FigureDocument; outputId: string; stem: string } | null {
    const run = s.run;
    if (!run || !s.active) return null;
    const outcome = s.commit.commit();
    if (!outcome || outcome.kind === "refused") return null;
    const sheet = sansSheet(run, s.active.name, s.qUnit, s.iUnit);
    const known = figureOver(outcome.outputId);
    if (known) return { doc: known, outputId: outcome.outputId, stem: sheet.name };
    const name = dedupeWindowTitle(`${sheet.name} figure`, editableFigureNames());
    const doc = sansFigureDocument(nextFigureId(), name, outcome.outputId, sheet.look, sheet.errorRoles);
    addEditableFigure(doc, "small-angle scattering figure");
    return { doc, outputId: outcome.outputId, stem: sheet.name };
  }

  function openFigure(): void {
    const made = ensureFigure();
    if (!made) return;
    openEditableFigure(made.doc.id);
    setStatus(`opened the figure "${made.doc.name}"`);
  }

  async function addToReport(): Promise<void> {
    const run = s.run;
    if (!run || !s.active || busy) return;
    setBusy(true);
    try {
      const made = ensureFigure();
      if (!made) throw new Error("the worksheet for the figure could not be added");
      const spec = buildFigureSpecFromDocument(made.doc, datasetById(made.outputId), made.stem, { dpi: REPORT_DPI, ...reportRenderOptions() });
      const block = figureBlockFromSpec(spec, made.stem, `${made.stem}: data as points with error bars, fit as a line.`);
      await attachSpecPreview(block, spec);
      const head = sansHeadline(run, s.qUnit, lengthUnit(s.qUnit));
      const notes = run.mode === "guinier" ? [...run.res.warnings, ...run.res.notes] : run.mode === "power" ? [...run.res.warnings, run.res.reading].filter(Boolean) : run.mode === "model" ? run.res.warnings.filter((w) => !w.startsWith("Not smeared")) : [];
      const title = `Small-angle scattering — ${s.active.name}`;
      const report = sansReportSheet({
        title, headline: head, rows: sansRows(s), settings: settingLines(s), notes, figure: block,
        refs: [{ kind: "dataset", id: s.active.id, name: s.active.name }, { kind: "dataset", id: made.outputId, name: made.stem }, { kind: "figure", id: made.doc.id, name: made.doc.name }],
      });
      addReportWithProvenance(title, report, s.active.id);
      toast(`added to the reports: ${title}`, "ok");
    } catch (e) {
      const msg = `could not add to the report: ${e instanceof Error ? e.message : "unknown error"}`;
      setStatus(msg, "danger");
      toast(msg, "danger");
    } finally {
      setBusy(false);
    }
  }

  return { openFigure, addToReport, reporting: busy };
}
