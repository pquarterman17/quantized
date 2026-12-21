// Small-angle scattering window: the results table (pure). One row per quantity with its
// error and unit; the same rows are shown, copied as TSV and saved as CSV.

import type { GuinierResult, ModelFitResult, PowerLawResult } from "../../../lib/api/sans";
import { fmtNum } from "../../../lib/format";
import { lengthUnit, qLabel, type QUnit } from "./sansInput";

export interface SansRow {
  quantity: string;
  value: number | null;
  error: number | null;
  unit: string;
}

const num = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A value with its error to the precision the error supports: the error to two significant figures,
 *  the value to the same decimal place (38.7 ± 1.3). No error: the plain number. */
export function fmtPm(v: number | null | undefined, e: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (e === null || e === undefined || !Number.isFinite(e) || e <= 0) return fmtNum(v);
  const scale = Math.abs(v) !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6) ? Math.floor(Math.log10(Math.abs(v))) : 0;
  const f = 10 ** scale;
  const exp = Math.floor(Math.log10(e / f));
  const step = 10 ** (exp - 1);
  const round = (x: number): string => {
    const r = Math.round(x / step) * step;
    return exp - 1 >= 0 ? String(r) : r.toFixed(1 - exp);
  };
  const text = `${round(v / f)} ± ${round(e / f)}`;
  return scale === 0 ? text : `(${text})e${scale}`;
}

/** A unit built from the intensity unit: blank when the file gave none (nothing is assumed). */
const perI = (iUnit: string, rest: string): string => (iUnit ? `${iUnit}${rest}` : "");

export function guinierRows(r: GuinierResult, unit: QUnit, iUnit: string): SansRow[] {
  const len = lengthUnit(unit);
  const q = qLabel(unit);
  const rows: SansRow[] = [
    { quantity: `${r.size_name} (${r.form})`, value: num(r.size), error: num(r.size_err), unit: len },
    { quantity: r.intercept_name, value: num(r.i0), error: num(r.i0_err), unit: r.form === "sphere" ? iUnit : "" },
  ];
  if (r.form === "sphere") rows.push({ quantity: "radius of a uniform sphere, sqrt(5/3)·Rg", value: num(r.radius_uniform), error: r.size_err == null ? null : num(r.size_err * Math.sqrt(5 / 3)), unit: len });
  if (r.form === "rod") rows.push({ quantity: "radius of a uniform rod, sqrt(2)·Rc", value: num(r.radius_uniform), error: r.size_err == null ? null : num(r.size_err * Math.SQRT2), unit: len });
  if (r.form === "disc") rows.push({ quantity: "thickness of a flat sheet, sqrt(12)·Rt", value: num(r.thickness), error: r.size_err == null ? null : num(r.size_err * Math.sqrt(12)), unit: len });
  rows.push(
    { quantity: "slope of the line", value: num(r.slope), error: num(r.slope_err), unit: `${len}²` },
    { quantity: "Q, first point", value: num(r.q_first), error: null, unit: q },
    { quantity: "Q, last point", value: num(r.q_last), error: null, unit: q },
    { quantity: `Q·${r.size_name}, first point`, value: num(r.qsize_min), error: null, unit: "" },
    { quantity: `Q·${r.size_name}, last point (limit ${r.qsize_limit})`, value: num(r.qsize_max), error: null, unit: "" },
    { quantity: "points in the range", value: r.n_points, error: null, unit: "" },
    { quantity: "reduced chi-squared", value: num(r.chi2_red), error: null, unit: "" },
  );
  return rows;
}

export function powerRows(r: PowerLawResult, unit: QUnit, iUnit: string): SansRow[] {
  const q = qLabel(unit);
  return [
    { quantity: r.exponent_fixed ? "exponent n (held)" : "exponent n", value: num(r.exponent), error: r.exponent_fixed ? null : num(r.exponent_err), unit: "" },
    { quantity: r.exponent === 4 && r.exponent_fixed ? "Porod constant P" : "constant P", value: num(r.constant), error: num(r.constant_err), unit: perI(iUnit, `·${q}^-n`) },
    { quantity: r.background_fitted ? "background B" : "background B (held)", value: num(r.background), error: r.background_fitted ? num(r.background_err) : null, unit: iUnit },
    { quantity: "Q, first point", value: num(r.q_first), error: null, unit: q },
    { quantity: "Q, last point", value: num(r.q_last), error: null, unit: q },
    { quantity: "decades in Q", value: num(r.decades), error: null, unit: "" },
    { quantity: "points in the range", value: r.n_points, error: null, unit: "" },
    { quantity: "reduced chi-squared", value: num(r.chi2_red), error: null, unit: "" },
  ];
}

/** Parameter names carry their unit in brackets: "radius (Å)" is the quantity "radius" in Å. */
export function modelRows(r: ModelFitResult, unit: QUnit, iUnit: string): SansRow[] {
  const q = qLabel(unit);
  const rows: SansRow[] = r.param_names.map((full, k) => {
    const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(full);
    const held = r.fixed[k] === true;
    return {
      quantity: `${m ? m[1] : full}${held ? " (held)" : ""}`, value: num(r.params[k]),
      error: held ? null : num(r.errors[k]), unit: m ? m[2]! : "",
    };
  });
  rows.push(
    { quantity: "smearing", value: null, error: null, unit: r.smearing === "none" ? "not smeared" : r.smearing === "pinhole" ? "pinhole (dQ)" : "slit (dQl)" },
    { quantity: "points in the range", value: r.n_points, error: null, unit: "" },
    { quantity: "reduced chi-squared", value: num(r.chi2_red), error: null, unit: "" },
    { quantity: "intensity unit", value: null, error: null, unit: iUnit || "not given" },
    { quantity: "Q unit", value: null, error: null, unit: q },
  );
  return rows;
}

export const rowsToCells = (rows: readonly SansRow[]): string[][] =>
  rows.map((r) => [r.quantity, fmtNum(r.value), r.error == null ? "—" : fmtNum(r.error), r.unit]);

const csvCell = (s: string): string => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

/** The table as text: full precision, tab or comma separated, with a header line. */
export function rowsToText(rows: readonly SansRow[], sep: "\t" | ","): string {
  const cell = (s: string) => (sep === "," ? csvCell(s) : s);
  const head = ["quantity", "value", "error", "unit"].map(cell).join(sep);
  const body = rows.map((r) => [r.quantity, r.value == null ? "" : String(r.value), r.error == null ? "" : String(r.error), r.unit].map(cell).join(sep));
  return [head, ...body].join("\n") + "\n";
}
