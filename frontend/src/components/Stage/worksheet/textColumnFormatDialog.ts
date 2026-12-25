// Format... on a text column (the grid's read-only text cells of a CSV import): choose Date, Time of day, Month or
// Weekday and its pattern; the dialog shows the first three results, lists the cells it cannot read (they become missing
// only after a yes), and turns the column into a numeric column of the same name in one undo step.

import { DEFAULT_PATTERN, TIME_KINDS, type ColumnTime, type TimeKind, formatTimeCell, patternsOf, sampleOf } from "../../../lib/columnTime";
import { parseTimeCell } from "../../../lib/columnTimeParse";
import { noteDialog } from "../../../lib/dialogReopen";
import { isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { convertTextColumnToTime } from "../../../store/textColumnToTime";
import { askParams } from "../../overlays/ParamDialog";

const KIND_LABELS: Record<TimeKind, string> = { date: "Date", time: "Time of day", month: "Month", weekday: "Weekday" };
const NAME_LABELS: Record<string, string> = { number: "Number", Mar: "Short name (Mar, Tue)", March: "Full name (March, Tuesday)" };
const labelsOf = (kind: TimeKind): Record<string, string> =>
  Object.fromEntries(patternsOf(kind).map((p) => [p, kind === "date" || kind === "time" ? `${p}    ${sampleOf({ kind, pattern: p })}` : NAME_LABELS[p]]));

/** The "Format…" entry of a text column's menu: only a direct-import text column (`metadata.text_columns`) of a sheet that can be edited. */
export function textColumnFormatItems(ds: Dataset, textName: string): { label: string; title: string; run: () => void }[] {
  const raw = ds.data.metadata?.["text_columns"] as Record<string, unknown> | undefined;
  if (isRederived(ds) || !Array.isArray(raw?.[textName])) return [];
  return [{ label: "Format column…", title: "Read this text column as dates, times, months or weekdays and turn it into a number column.", run: () => void textColumnFormatDialog(ds, textName) }];
}

async function textColumnFormatDialog(ds: Dataset, textName: string): Promise<void> {
  noteDialog("Format", ds, [], (d) => textColumnFormatDialog(d, textName));
  const raw = ds.data.metadata?.["text_columns"] as Record<string, unknown> | undefined;
  const cells = raw && Array.isArray(raw[textName]) ? (raw[textName] as unknown[]).map((c) => (c == null ? "" : String(c))) : null;
  if (!cells) return;
  const kinds = TIME_KINDS.map((k) => KIND_LABELS[k]);
  const read = (p: Record<string, number | string | boolean>): ColumnTime => {
    const kind = TIME_KINDS[Math.max(0, kinds.indexOf(String(p.kind)))];
    return { kind, pattern: String(p[kind === "date" ? "datePattern" : kind === "time" ? "timePattern" : "namePattern"]) };
  };
  const results = (ct: ColumnTime) => cells.map((c) => ({ shown: c, r: parseTimeCell(c, ct) }));
  const p = await askParams(
    `Format — ${textName}`,
    [
      { key: "kind", label: "Read the text as", type: "select", options: kinds, default: KIND_LABELS.date },
      { key: "datePattern", label: "Date pattern", type: "select", options: [...patternsOf("date")], optionLabels: labelsOf("date"), default: DEFAULT_PATTERN.date, hint: "Date only", showIf: { key: "kind", is: [KIND_LABELS.date] } },
      { key: "timePattern", label: "Time pattern", type: "select", options: [...patternsOf("time")], optionLabels: labelsOf("time"), default: DEFAULT_PATTERN.time, hint: "Time of day only", showIf: { key: "kind", is: [KIND_LABELS.time] } },
      {
        key: "namePattern", label: "Month or weekday as", type: "select", options: [...patternsOf("month")], optionLabels: NAME_LABELS, default: "number", hint: "Month and Weekday only", showIf: { key: "kind", is: [KIND_LABELS.month, KIND_LABELS.weekday] },
        preview: (v) => {
          const ct = read(v);
          const ok = results(ct).filter((x) => "value" in x.r && Number.isFinite(x.r.value));
          const bad = results(ct).filter((x) => "error" in x.r && x.shown.trim() !== "").length;
          const first = ok.slice(0, 3).map((x) => formatTimeCell((x.r as { value: number }).value, ct)).join(", ");
          return `${first || "no cell can be read"}${bad ? `; ${bad} cell${bad === 1 ? "" : "s"} cannot be read` : ""}`;
        },
      },
    ],
    { confirmLabel: "Convert", message: "The text becomes a numeric column of the same name, in one undo step. Dates are stored as seconds since 1970 (UTC)." },
  );
  if (!p) return;
  const ct = read(p);
  const all = results(ct);
  const refused = all.flatMap((x, row) => (x.shown.trim() !== "" && "error" in x.r ? [{ row, shown: x.shown, reason: x.r.error }] : []));
  if (refused.length === all.filter((x) => x.shown.trim() !== "").length && refused.length > 0) {
    const first = refused[0];
    return void useApp.setState({ status: `format not applied: no cell can be read as a ${ct.kind} ("${first.shown}": ${first.reason})` });
  }
  if (refused.length) {
    const lines = refused.slice(0, 8).map((r) => `row ${r.row + 1}: "${r.shown}" — ${r.reason}`);
    const more = refused.length > lines.length ? `\n… and ${refused.length - lines.length} more` : "";
    const yes = await askParams("Cells that cannot be read", [], { confirmLabel: "Make them missing", message: `${refused.length} cell${refused.length === 1 ? "" : "s"} cannot be read and would become missing:\n${lines.join("\n")}${more}` });
    if (!yes) return;
  }
  const values = all.map((x) => ("value" in x.r ? x.r.value : Number.NaN));
  convertTextColumnToTime(ds.id, textName, values, { kind: ct.kind, digits: 0, pattern: ct.pattern });
}
