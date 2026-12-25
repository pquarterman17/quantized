// One force curve from a worksheet by column NAME, for the batch over selected
// worksheets (pure of React). Units come from each worksheet's own columns; the
// spring constant and sensitivity are the typed ones for every sheet, or each
// sheet's own header values when the panel's came from a file. A sheet that
// lacks a column or a calibration is an error row, never a guess.

import { forceAnalyze, forceHeader, type ForceBody } from "../../../lib/api/forceCurve";
import { columnByName, columnValues, statsBatchData, unitOfColumn } from "../../../lib/statsBatchColumns";
import type { Dataset } from "../../../lib/types";
import { parseField, pickColumns } from "../analysisextras/columnPicks";
import type { AnalysisBatchOutcome } from "../analysisselection/AnalysisBatchControls";
import { columnUnit, DEFL_UNITS, knownUnit, retractUnitProblem, retractZ, Z_UNITS } from "./forceGuess";
import { forceBody, type ForceSettings } from "./forceRequest";
import { forceSummaryValues } from "./forceTable";

export interface BatchColumns {
  z: string;
  defl: string;
  retract: string | null;
  /** What the panel's own columns state: the unit set there answers for a unit the picker does not list. */
  stated?: { z: string; defl: string };
}

const itemUnit = (own: string, stated: string | undefined, set: string, allowed: readonly string[]): string =>
  !knownUnit(own, allowed) && own.trim() === stated?.trim() ? set : columnUnit(own, allowed, set);

const finiteRows = (cols: number[][]): number[][] => {
  const keep = cols[0]!.map((_, i) => cols.every((c) => Number.isFinite(c[i])));
  return cols.map((c) => c.filter((_, i) => keep[i]));
};

export async function runForceItem(dataset: Dataset, names: BatchColumns, s: ForceSettings): Promise<AnalysisBatchOutcome> {
  const data = statsBatchData(dataset);
  const zi = columnByName(data, names.z);
  const yi = columnByName(data, names.defl);
  const ri = names.retract ? columnByName(data, names.retract) : null;
  const zri = retractZ(data.metadata, pickColumns({ ...dataset, data }), zi, yi, ri);
  const picked = [zi, yi, ...(ri === null ? [] : [ri]), ...(zri === null ? [] : [zri])];
  const [z, y, yr, zr] = finiteRows(picked.map((i) => columnValues(data, i)));
  if (!z || z.length < 8) throw new Error("fewer than 8 rows with numbers in the picked columns");
  const zUnit = itemUnit(unitOfColumn(data, names.z), names.stated?.z, s.zUnit, Z_UNITS);
  const deflUnit = itemUnit(unitOfColumn(data, names.defl), names.stated?.defl, s.deflUnit, DEFL_UNITS);
  const problem = names.retract ? retractUnitProblem(unitOfColumn(data, names.defl), unitOfColumn(data, names.retract), deflUnit) : null;
  if (problem) throw new Error(problem);
  const local: ForceSettings = { ...s, zUnit, deflUnit, spring: { ...s.spring }, sens: { ...s.sens } };
  if (s.spring.source === "file" || s.sens.source === "file") {
    const hints = await forceHeader(dataset.data.metadata ?? {});
    if (s.spring.source === "file") {
      if (!hints.spring_constant) throw new Error("this worksheet's header has no spring constant: type one");
      local.spring = { text: String(hints.spring_constant.value), source: "file", from: hints.spring_constant.source };
    }
    if (s.sens.source === "file") {
      local.sens = hints.sensitivity ? { text: String(hints.sensitivity.value), source: "file", from: hints.sensitivity.source } : { text: "", source: "typed", from: "" };
    }
  }
  const body = forceBody(local, z, y, yr ?? null, zr ?? null);
  if (typeof body === "string") throw new Error(body);
  const res = await forceAnalyze(body as ForceBody);
  const warnings = res.warnings.slice(0, 3);
  return { values: forceSummaryValues(res), warnings };
}

/** Why the batch cannot run with the panel's settings (before any worksheet is read). */
export function batchBlocked(s: ForceSettings): string | null {
  if (parseField(s.spring.text) === null && s.spring.source === "typed") return "Type a spring constant, or take it from the file header, to get forces.";
  return null;
}
