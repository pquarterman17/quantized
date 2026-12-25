// Small-angle scattering window: one worksheet of a batch (Guinier or power law). Columns are read by
// NAME (a missing or duplicated name is an error row), through the worksheet's analysis view; every setting
// is the panel's. A worksheet whose Q unit is known and differs from the panel's is an error row, and so is a
// slit-smeared one in a Guinier batch (the route refuses it). Nothing here is a new fit: the rows come from the single run's routes.

import { sansGuinier, sansPowerLaw } from "../../../lib/api/sans";
import { columnByName, columnValues, statsBatchData, unitOfColumn } from "../../../lib/statsBatchColumns";
import type { Dataset } from "../../../lib/types";
import type { AnalysisBatchOutcome } from "../analysisselection/AnalysisBatchControls";
import { guessPicks, guessQUnit, slitLength, type QUnit } from "./sansInput";

export const GUINIER_BATCH_HEADERS = ["Size", "± error", "I(0)", "± error", "Q first", "Q last", "Q·size at the top", "Points"] as const;
export const POWER_BATCH_HEADERS = ["Exponent n", "± error", "Constant P", "Background B", "Q first", "Q last", "Points"] as const;

/** The panel's columns by name, and its settings, as every worksheet of the batch reads them. */
export interface SansBatchSettings {
  mode: "guinier" | "power";
  qName: string; iName: string; diName: string | null; dqlName: string | null; dqName: string | null;
  /** "none" was picked as the slit column of a worksheet that has one: no worksheet's slit is used. */
  slitOff?: boolean;
  qUnit: QUnit;
  form: "sphere" | "rod" | "disc"; auto: boolean; qMin: number | null; qMax: number | null;
  nFixed: number | null; bgMode: "fit" | "zero" | "hold"; bgValue: number | null;
}

const num = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function sansBatchItem(dataset: Dataset, s: SansBatchSettings): Promise<AnalysisBatchOutcome> {
  const data = statsBatchData(dataset);
  const q = columnByName(data, s.qName);
  const known = guessQUnit(unitOfColumn(data, s.qName), s.qName);
  if (known !== null && known !== s.qUnit) {
    throw new Error(`this worksheet's Q is in ${known === "1/A" ? "1/Å" : "1/nm"} but the batch is set to ${s.qUnit === "1/A" ? "1/Å" : "1/nm"}.`);
  }
  const i = columnByName(data, s.iName);
  const di = s.diName ? columnByName(data, s.diName) : null;
  const dql = s.dqlName ? columnByName(data, s.dqlName) : null;
  const dqc = s.dqName ? columnByName(data, s.dqName) : null;
  // A worksheet's own dQl column counts even when the panel's worksheet has none: slit data are never run as if
  // not smeared (the Guinier route refuses them with its reason, the power law smears the model). "None" picked by hand
  // on a worksheet that has one is a choice, and holds for the batch.
  const slit = dql ?? (s.slitOff ? null : guessPicks(data).dql);
  const rows = data.time.map((_, k) => k).filter((k) => [q, i, di, dql, dqc].every((c) => c === null || Number.isFinite(columnValues(data, c)[k]!)));
  if (rows.length === 0) throw new Error("no row has a finite value in every column the batch reads.");
  const pick = (c: number): number[] => rows.map((k) => columnValues(data, c)[k]!);
  const body = {
    q: pick(q), i: pick(i), di: di === null ? undefined : pick(di), q_unit: s.qUnit,
    dq: dqc === null ? undefined : pick(dqc),
    slit_length: slit === null ? undefined : slitLength(pick(slit)) ?? undefined,
    q_min: s.qMin ?? undefined, q_max: s.qMax ?? undefined,
  };
  if (s.mode === "guinier") {
    const r = await sansGuinier({ ...body, form: s.form, auto: s.auto });
    return {
      values: [num(r.size), num(r.size_err), num(r.i0), num(r.i0_err), num(r.q_first), num(r.q_last), num(r.qsize_max), r.n_points],
      warnings: [...r.warnings, ...r.notes],
    };
  }
  const r = await sansPowerLaw({
    ...body, n_fixed: s.nFixed ?? undefined, fit_background: s.bgMode === "fit",
    background: s.bgMode === "hold" ? s.bgValue : s.bgMode === "zero" ? 0 : (s.bgValue ?? undefined),
  });
  return { values: [num(r.exponent), num(r.exponent_err), num(r.constant), num(r.background), num(r.q_first), num(r.q_last), r.n_points], warnings: r.warnings };
}
