// Format... on a column: how its numbers are SHOWN. The numeric kinds (decimal places, scientific, engineering,
// significant digits, percent, custom pattern) change only the text of the grid; Date, Time of day, Month and Weekday
// also say what the stored number MEANS (lib/columnTime.ts), so on a column of plain numbers the dialog asks what they
// are (seconds since 1970, Excel days, Origin day numbers, seconds since midnight, a fraction of a day), shows the
// first three results, and converts them in one undo step. On a text column whose cells read as dates it offers to
// read them; cells it cannot read are listed and become missing only after a yes. A live sample shows the result.

import {
  NUMBER_FORMAT_KINDS,
  NUMBER_FORMAT_LABELS,
  type NumericFormatKind,
  formatCellNumber,
  formatNumber,
  parseNumberPattern,
  type NumberFormat,
} from "../../../lib/columnProps";
import { columnTimeKind } from "../../../lib/columnKind";
import { DEFAULT_PATTERN, TIME_KINDS, type ColumnTime, type TimeKind, formatTimeCell, patternsOf, sampleOf } from "../../../lib/columnTime";
import { planTimeFormat, firstResults } from "../../../lib/columnTimePlan";
import { UNIT_LABELS, type NumberUnit } from "../../../lib/columnTimeParse";
import { originNumberUnit } from "../../../lib/originColumnHint";
import { noteDialog } from "../../../lib/dialogReopen";
import type { Dataset } from "../../../lib/types";
import { applyColumnTimeFormat } from "../../../store/columnTimeFormat";
import { useApp } from "../../../store/useApp";
import { setColumnFormat } from "../../../store/worksheetColumns";
import { askParams, type ParamValues } from "../../overlays/ParamDialog";

const KIND_LABELS: Record<TimeKind, string> = { date: "Date", time: "Time of day", month: "Month", weekday: "Weekday" };
const NAME_LABELS: Record<string, string> = { number: "Number", Mar: "Short name (Mar, Tue)", March: "Full name (March, Tuesday)" };
const UNITS = Object.keys(UNIT_LABELS) as NumberUnit[];
const PATTERN_KEY: Record<TimeKind, string> = { date: "datePattern", time: "timePattern", month: "namePattern", weekday: "namePattern" };

const patternLabels = (kind: TimeKind): Record<string, string> =>
  Object.fromEntries(patternsOf(kind).map((p) => [p, kind === "date" || kind === "time" ? `${p}    ${sampleOf({ kind, pattern: p })}` : NAME_LABELS[p]]));

/** Format... : the display format of `cols` (Auto clears it). */
export async function columnFormatDialog(ds: Dataset, cols: readonly number[]): Promise<void> {
  noteDialog("Format", ds, cols, columnFormatDialog);
  const current = ds.columnProps?.[cols[0]]?.format;
  const now = columnTimeKind(ds, cols[0]);
  // An imported Origin Date / Time column that is not one yet: the dialog opens ready to convert its day numbers (nothing converts by itself).
  const origin = !now && !current && cols.length === 1 && cols[0] >= 0 ? originNumberUnit(ds.data, cols[0]) : null;
  const labels: Record<string, string> = { auto: NUMBER_FORMAT_LABELS.auto, ...Object.fromEntries(NUMBER_FORMAT_KINDS.map((k) => [k, NUMBER_FORMAT_LABELS[k]])), ...KIND_LABELS };
  const kinds = ["auto", ...NUMBER_FORMAT_KINDS, ...TIME_KINDS] as const;
  const options = kinds.map((k) => labels[k]);
  const first = cols[0] < 0 ? ds.data.time : ds.data.values.map((row) => row[cols[0]]);
  const sample = first.find((v) => Number.isFinite(v)) ?? 1234.5678;

  /** Each field is shown only for the displays that read it. */
  const on = (...ks: (NumericFormatKind | TimeKind)[]) => ({ key: "kind", is: ks.map((k) => labels[k]) });
  const kindOf = (p: ParamValues) => kinds[Math.max(0, options.indexOf(String(p.kind)))];
  const timeOf = (p: ParamValues): ColumnTime | null => {
    const k = kindOf(p);
    return (TIME_KINDS as readonly string[]).includes(k) ? { kind: k as TimeKind, pattern: String(p[PATTERN_KEY[k as TimeKind]]) } : null;
  };
  const unitOf = (p: ParamValues): NumberUnit => UNITS[Math.max(0, UNITS.map((u) => UNIT_LABELS[u]).indexOf(String(p.numbers)))];
  const read = (p: ParamValues): NumberFormat | null => {
    const kind = kindOf(p);
    if (kind === "auto") return null;
    const ct = timeOf(p);
    if (ct) return { kind: ct.kind, digits: 0, pattern: ct.pattern };
    return {
      kind,
      digits: Number(p.digits),
      ...(p.thousands === true && (kind === "decimal" || kind === "percent") ? { thousands: true } : {}),
      ...(kind === "custom" ? { pattern: String(p.pattern).trim() } : {}),
    };
  };
  const show = (p: ParamValues): string => {
    const ct = timeOf(p);
    if (ct) {
      const plan = planTimeFormat(ds, cols, ct, unitOf(p));
      if (plan.problem) return plan.problem;
      const cells = firstResults(ds, cols[0], plan);
      const shown = cells.map((v) => formatTimeCell(v, ct)).join(", ");
      const bad = plan.refused.length ? `; ${plan.refused.length} cell${plan.refused.length === 1 ? "" : "s"} cannot be read` : "";
      return `${shown || sampleOf(ct)}${bad}`;
    }
    const f = read(p);
    if (!f) return "Auto: the grid picks one notation for the column";
    if (f.kind === "custom") {
      const parsed = parseNumberPattern(f.pattern ?? "");
      if (typeof parsed === "string") return parsed;
    }
    return formatCellNumber(sample, f, formatNumber);
  };

  const datePattern = now?.kind === "date" ? now.pattern : DEFAULT_PATTERN.date;
  const p = await askParams(
    cols.length > 1 ? `Format — ${cols.length} columns` : "Format",
    [
      { key: "kind", label: "Display", type: "select", options, default: labels[now?.kind ?? current?.kind ?? (origin === "origin-days" ? "date" : origin ? "time" : "auto")] },
      { key: "digits", label: "Digits", type: "number", default: current?.digits ?? 3, hint: "decimal places, or significant digits", showIf: on("decimal", "sci", "eng", "sig", "general", "percent") },
      { key: "thousands", label: "Thousands separators", type: "boolean", default: current?.thousands === true, hint: "Decimal places and Percent only", showIf: on("decimal", "percent") },
      {
        key: "pattern", label: "Custom pattern", type: "text", default: current?.kind === "custom" ? current.pattern ?? "#,##0.00" : "#,##0.00", placeholder: "#,##0.00",
        hint: "Custom pattern only: 0 and # for digits, one dot, E+0, %, and text around them (for example $#,##0.00 or 0.0E+00)",
        showIf: on("custom"),
      },
      { key: "datePattern", label: "Date pattern", type: "select", options: [...patternsOf("date")], optionLabels: patternLabels("date"), default: datePattern === "auto" ? DEFAULT_PATTERN.date : datePattern, hint: "Date only", showIf: on("date") },
      { key: "timePattern", label: "Time pattern", type: "select", options: [...patternsOf("time")], optionLabels: patternLabels("time"), default: now?.kind === "time" && now.pattern !== "auto" ? now.pattern : DEFAULT_PATTERN.time, hint: "Time of day only", showIf: on("time") },
      { key: "namePattern", label: "Month or weekday as", type: "select", options: [...patternsOf("month")], optionLabels: NAME_LABELS, default: (now?.kind === "month" || now?.kind === "weekday") ? now.pattern : "number", hint: "Month and Weekday only", showIf: on("month", "weekday") },
      {
        key: "numbers", label: "The numbers are", type: "select", options: UNITS.map((u) => UNIT_LABELS[u]), default: UNIT_LABELS[origin ?? "as-is"],
        hint: "Date and Time of day only: what the column's numbers mean now (a text column is read as text)",
        showIf: on("date", "time"),
        preview: show, // the sample line stays whatever is shown
      },
    ],
    { confirmLabel: "Apply", message: "Display only for numbers. A date, time, month or weekday keeps its number: dates are seconds since 1970 (UTC), times seconds since midnight, months 1 to 12, weekdays 1 (Sunday) to 7." },
  );
  if (!p) return;
  const format = read(p);
  const ct = timeOf(p);
  if (format?.kind === "custom") {
    const parsed = parseNumberPattern(format.pattern ?? "");
    if (typeof parsed === "string") return void useApp.setState({ status: `number format not applied: ${parsed}` });
  }
  if (!ct || !format) return setColumnFormat(ds.id, cols, format);
  const plan = planTimeFormat(ds, cols, ct, unitOf(p));
  if (plan.problem) return void useApp.setState({ status: `format not applied: ${plan.problem}` });
  if (plan.refused.length) {
    const lines = plan.refused.slice(0, 8).map((r) => `row ${r.row + 1}: "${r.shown}" — ${r.reason}`);
    const more = plan.refused.length > lines.length ? `\n… and ${plan.refused.length - lines.length} more` : "";
    const yes = await askParams(
      "Cells that cannot be read",
      [],
      { confirmLabel: "Make them missing", message: `${plan.refused.length} cell${plan.refused.length === 1 ? "" : "s"} cannot be read and would become missing:\n${lines.join("\n")}${more}` },
    );
    if (!yes) return;
  }
  applyColumnTimeFormat(ds.id, cols, format, plan);
}
