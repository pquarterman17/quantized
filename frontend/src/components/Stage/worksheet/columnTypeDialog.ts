// Type > Number / Text / Text and numbers on a column (W13). What a change does to every cell is planned FIRST
// (lib/columnTypeConvert.ts holds the reading rule): Text > Number asks for the decimal mark, lists the cells that
// would be lost (they become missing only after a yes) and the ones whose text would change ("007" shows as 7);
// Number > Text shows what the numbers become ("as the grid shows them") before it writes. Nothing is written until the
// dialog is confirmed, and the change is one undo step that restores the exact numbers.

import { cellTextAt, columnTypeOf, type ColumnType } from "../../../lib/cellText";
import { columnTimeKind } from "../../../lib/columnKind";
import { formatComplex, imagColumn } from "../../../lib/complexColumn";
import { readCells } from "../../../lib/complexConvert";
import { type DecimalMark, planToNumbers } from "../../../lib/columnTypeConvert";
import { missingTextCodes } from "../../../lib/missingCodes";
import { noteDialog } from "../../../lib/dialogReopen";
import type { Dataset } from "../../../lib/types";
import { setColumnsType, typeRefusal } from "../../../store/columnTypeSet";
import { useApp } from "../../../store/useApp";
import { askParams } from "../../overlays/ParamDialog";
import { gridFormatters } from "./cellFormat";

const MARKS: Record<string, DecimalMark> = { "Dot (1.5 and 1,500)": ".", "Comma (1,5 and 1.500)": "," };

const rowsOf = (ds: Dataset, col: number) => ds.data.values.map((_, r) => cellTextAt(ds.data, r, col) ?? "");
const nth = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Change `cols` to type `to`: plan, list, ask, then write in one undo step. */
export async function changeColumnType(ds: Dataset, cols: readonly number[], to: ColumnType): Promise<void> {
  noteDialog("Type", ds, cols, (d, c) => changeColumnType(d, c, to));
  const why = typeRefusal(ds, cols);
  if (why) return void useApp.setState({ status: `type not changed: ${why}` });
  const todo = cols.filter((c) => columnTypeOf(ds, c) !== to);
  if (todo.length === 0) return;
  let mark: DecimalMark = ".";
  const codes = (c: number) => missingTextCodes(ds, c);
  const fmt = gridFormatters(ds.data.time, ds.data.values, ds.columnProps, (c) => columnTimeKind(ds, c));
  const asShown = (c: number, v: number, r: number) => fmt(c)(v, r);

  if (to === "number" && !todo.some((c) => columnTypeOf(ds, c) === "complex")) {
    const withText = todo.filter((c) => rowsOf(ds, c).some((t) => t !== ""));
    if (withText.length) {
      const plan = (m: DecimalMark) => withText.map((c) => ({ c, p: planToNumbers(rowsOf(ds, c), ds.data.values.map((row) => row[c]), m, codes(c)) }));
      const summary = (m: DecimalMark): string => {
        const ps = plan(m);
        const lost = ps.reduce((n, x) => n + x.p.lost.length, 0);
        const changed = ps.reduce((n, x) => n + x.p.changed.length, 0);
        return `${lost ? `${nth(lost, "cell")} cannot be read and would become missing. ` : "Every filled cell reads as a number. "}${changed ? `${nth(changed, "cell")} would lose leading zeros.` : ""}`;
      };
      const labels = Object.keys(MARKS);
      const p = await askParams(
        withText.length > 1 ? `Type: Number — ${withText.length} columns` : "Type: Number",
        [{ key: "mark", label: "Decimal mark", type: "select", options: labels, default: labels[0], hint: "How a number is written in the text", preview: (v) => summary(MARKS[String(v.mark)] ?? ".") }],
        { confirmLabel: "Continue", message: "Text that reads as a number becomes one. Nothing is written until you have seen what would be lost." },
      );
      if (!p) return;
      mark = MARKS[String(p.mark)] ?? ".";
      const lines: string[] = [];
      for (const { c, p: one } of plan(mark)) {
        for (const x of one.lost.slice(0, 6)) lines.push(`${ds.data.labels[c]} row ${x.row + 1}: "${x.shown}" — ${x.reason}`);
        for (const x of one.changed.slice(0, 3)) lines.push(`${ds.data.labels[c]} row ${x.row + 1}: "${x.shown}" would show as ${x.becomes} (leading zeros are lost)`);
      }
      const total = plan(mark).reduce((n, x) => n + x.p.lost.length + x.p.changed.length, 0);
      if (total > 0) {
        const more = total > lines.length ? `\n… and ${total - lines.length} more` : "";
        const yes = await askParams("Cells that would be lost", [], { confirmLabel: "Convert anyway", message: `${nth(total, "cell")} would be lost or changed (Undo brings the text back):\n${lines.join("\n")}${more}` });
        if (!yes) return;
      }
    }
  } else if (to === "complex" || todo.some((c) => columnTypeOf(ds, c) === "complex")) {
    // Into Complex: a text that is not a + bi becomes a blank cell. Out of Complex into Number: the imaginary parts are lost.
    const lines: string[] = [];
    for (const c of todo) {
      if (to === "complex") for (const x of readCells(ds.data, c).bad.slice(0, 6)) lines.push(`${ds.data.labels[c]} row ${x.row + 1}: "${x.shown}" — ${x.reason}, it becomes blank`);
      else if ((to as ColumnType) === "number") {
        const im = imagColumn(ds.data, c);
        ds.data.values.forEach((row, r) => {
          if (typeof im?.[r] === "number" && im[r] !== 0 && lines.length < 6) lines.push(`${ds.data.labels[c]} row ${r + 1}: ${formatComplex(row[c], im[r])} — the imaginary part ${im[r]} is lost`);
        });
      }
    }
    if (lines.length) {
      const yes = await askParams(to === "complex" ? "Cells that are not complex numbers" : "Imaginary parts that would be lost", [], { confirmLabel: to === "complex" ? "Make them blank" : "Convert anyway", message: `${lines.join("\n")}\nUndo brings them back.` });
      if (!yes) return;
    }
  } else if (to === "text") {
    const c = todo[0];
    const sample = ds.data.values.flatMap((row, r) => (Number.isFinite(row[c]) ? [`${row[c]} → ${asShown(c, row[c], r)}`] : [])).slice(0, 3);
    const yes = await askParams(
      todo.length > 1 ? `Type: Text — ${todo.length} columns` : "Type: Text",
      [],
      { confirmLabel: "Convert", message: `Numbers become the text the grid shows now${sample.length ? ` (${sample.join(", ")})` : ""}. Set the display format first for more digits. Undo restores the exact numbers.` },
    );
    if (!yes) return;
  }
  setColumnsType(ds.id, todo, to, (c, d) => ({ show: (v, r) => gridFormatters(d.data.time, d.data.values, d.columnProps, (k) => columnTimeKind(d, k))(c)(v, r), mark, textCodes: missingTextCodes(d, c) }));
}
