// The numbers of one force curve as table rows, step sentences, CSV and a text
// report (pure). Every row says where its number came from; an empty one says why.

import { fmtNum } from "../../../lib/format";
import type { ForceQuantity, ForceResult } from "../../../lib/api/forceCurve";

export interface TableRow {
  key: string;
  label: string;
  value: string;
  error: string;
  unit: string;
  source: string;
  note: string;
}

const LABELS: Record<string, string> = {
  adhesion_force: "Adhesion force",
  adhesion_energy: "Adhesion energy",
  contact_point: "Contact point (Z)",
  contact_point_fit: "Contact point from the fit (Z)",
  sensitivity: "Deflection sensitivity",
  spring_constant: "Spring constant",
  contact_slope: "Contact slope",
  sample_stiffness: "Sample stiffness",
  modulus: "Young's modulus",
  adhesion_dmt: "Pull-in force (DMT fit)",
};
export const ROW_ORDER = Object.keys(LABELS);

const row = (key: string, q: ForceQuantity): TableRow => ({
  key,
  label: LABELS[key] ?? key,
  value: q.value === null ? "—" : fmtNum(q.value),
  error: q.value === null || q.error === null ? "" : fmtNum(q.error),
  unit: q.unit,
  source: q.source,
  note: q.note,
});

/** Rows in the fixed order of the table the user ships (file, adhesion, energy, contact, calibration, stiffness). */
export function forceRows(res: ForceResult): TableRow[] {
  return ROW_ORDER.filter((k) => res.quantities[k]).map((k) => row(k, res.quantities[k]!));
}

/** One CSV text cell. */
const cell = (v: string | number): string => {
  const t = String(v);
  const safe = /^[=+@\t\r]/.test(t) || (/^-/.test(t) && !/^-?\d/.test(t)) ? `'${t}` : t;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The results table as CSV: one row per quantity. */
export function forceTableCsv(file: string, res: ForceResult): string {
  const lines = [["file", "quantity", "value", "error", "unit", "source", "note"].join(",")];
  for (const r of forceRows(res)) {
    const q = res.quantities[r.key]!;
    lines.push([file, r.label, q.value ?? "", q.error ?? "", r.unit, r.source, r.note].map(cell).join(","));
  }
  for (const w of res.warnings) lines.push([file, "warning", "", "", "", "", w].map(cell).join(","));
  for (const n of res.notes) lines.push([file, "note", "", "", "", "", n].map(cell).join(","));
  return lines.join("\r\n") + "\r\n";
}

/** The curves as CSV: branch, Z, deflection as measured, baseline, separation, force. */
export function forceCurveCsv(res: ForceResult): string {
  const lines = [`branch,Z (nm),deflection (${res.unit}),baseline (${res.unit}),separation (nm),force (nN)`];
  for (const b of res.branches) {
    b.z.forEach((z, i) => {
      lines.push([b.name, z, b.deflection[i]!, b.baseline[i]!, b.separation?.[i] ?? "", b.force?.[i] ?? ""].join(","));
    });
  }
  return lines.join("\r\n") + "\r\n";
}

/** Batch summary values for one curve, in `FORCE_SUMMARY_HEADERS` order. */
export const FORCE_SUMMARY_HEADERS = [
  "Adhesion force (nN)", "Adhesion force error (nN)", "Adhesion energy (aJ)", "Adhesion energy error (aJ)",
  "Pull-off events", "Contact point (nm)", "Contact point error (nm)", "Sensitivity (nm/V)", "Spring constant (N/m)",
  "Contact slope", "Sample stiffness (N/m)", "Modulus (MPa)", "Modulus error (MPa)", "Notes",
] as const;

export function forceSummaryValues(res: ForceResult): (string | number | null)[] {
  const q = res.quantities;
  const v = (k: string): number | null => q[k]?.value ?? null;
  const e = (k: string): number | null => q[k]?.error ?? null;
  const why = ["adhesion_force", "adhesion_energy", "contact_point", "modulus"].flatMap((k) => (q[k] && q[k]!.value === null && q[k]!.note ? [`${LABELS[k]}: ${q[k]!.note}`] : []));
  const notes = [...why, ...res.warnings.filter((w) => !why.some((x) => x.includes(w)))].join("; ");
  const forceUnit = q["adhesion_force"]?.unit;
  const adhesion = forceUnit === "nN" ? v("adhesion_force") : null; // in volts or nm the column's unit would be wrong
  return [
    adhesion, forceUnit === "nN" ? e("adhesion_force") : null, v("adhesion_energy"), e("adhesion_energy"),
    res.events, v("contact_point"), e("contact_point"), v("sensitivity"), v("spring_constant"),
    v("contact_slope"), v("sample_stiffness"), v("modulus"), e("modulus"), notes || null,
  ];
}

const sig = (v: number | null, e: number | null, unit: string): string =>
  v === null ? "not available" : `${fmtNum(v)}${e === null ? "" : ` ± ${fmtNum(e)}`} ${unit}`.trim();

/** The step-by-step account of how the numbers came about (what the report and the panel both show). */
export function forceSteps(res: ForceResult, fileName: string): string[] {
  const q = res.quantities;
  const lines: string[] = [];
  const [a, r] = [res.branches.find((b) => b.name === "approach"), res.branches.find((b) => b.name === "retract")];
  const parts = [a ? `approach ${a.z.length} points` : "", r ? `retract ${r.z.length} points` : ""].filter(Boolean).join(", ");
  lines.push(`Segments: ${parts}. ${res.runs.length ? `Z turns at row ${res.turn_row! + 1}.` : "Each direction came as its own column."}`);
  const bl = res.branches.map((b) => (b.baseline_z ? `${b.name} Z ${fmtNum(b.baseline_z[0])} to ${fmtNum(b.baseline_z[1])} nm` : `${b.name} baseline borrowed or off`));
  const waved = res.notes.some((n) => n.includes("baseline wave removed"));
  lines.push(`Baseline: a straight line${waved ? " plus a sine wave" : ""} on the part with no contact (${bl.join("; ")}). Noise ${fmtNum(res.noise)} ${res.noise_unit}.`);
  const cal = ["sensitivity", "spring_constant"].map((k) => (q[k] ? `${LABELS[k]!.toLowerCase()} ${fmtNum(q[k]!.value)} ${q[k]!.unit} (${q[k]!.source})` : `${LABELS[k]!.toLowerCase()} not given`));
  lines.push(`Calibration: ${cal.join("; ")}.`);
  const cp = q["contact_point"];
  lines.push(`Contact point: ${cp && cp.value !== null ? `${sig(cp.value, cp.error, cp.unit)}, by ${cp.source}` : `not found. ${cp?.note ?? ""}`}`);
  lines.push(`Z direction: ${res.z_direction === "toward" ? "Z grows toward the sample" : "Z grows away from the sample"}. Separation = (contact Z − Z) × direction + deflection; force = spring constant × deflection, positive pushes the tip away.`);
  const af = q["adhesion_force"];
  if (af) lines.push(`Adhesion: ${af.value === null ? `none reported. ${af.note}` : `${sig(af.value, af.error, af.unit)}${res.events > 1 ? `, deepest of ${res.events} pull-off events` : ""}`}`);
  lines.push(`File: ${fileName}`);
  return lines;
}

/** A plain-text report: the settings' consequences, every number with its source, the notes. */
export function forceReport(fileName: string, res: ForceResult, headerNotes: readonly string[] = []): string {
  const out = [`Force curve report: ${fileName}`, ""];
  out.push(...forceSteps(res, fileName).map((l) => `- ${l}`), "", "Numbers");
  for (const r of forceRows(res)) {
    out.push(`  ${r.label}: ${r.value}${r.error ? ` ± ${r.error}` : ""} ${r.value === "—" ? "" : r.unit}${r.source ? ` (${r.source})` : ""}${r.note ? ` — ${r.note}` : ""}`.trimEnd());
  }
  if (headerNotes.length) out.push("", "Calibration in the file header", ...headerNotes.map((n) => `  ${n}`));
  if (res.warnings.length) out.push("", "Warnings", ...res.warnings.map((w) => `  ${w}`));
  if (res.notes.length) out.push("", "Notes", ...res.notes.map((n) => `  ${n}`));
  return out.join("\n") + "\n";
}
