// Missing-value code... on a column or on the whole sheet (W22). "-9999" (also "-9999.0") or a word such as "NA";
// the dialog counts the cells it would make missing before it writes, and an empty field removes the codes.

import { columnTypeOf } from "../../../lib/cellText";
import { noteDialog } from "../../../lib/dialogReopen";
import { codesOf, describeCodes, parseCodes } from "../../../lib/missingCodes";
import type { Dataset } from "../../../lib/types";
import { codeColumns, setMissingCodes } from "../../../store/missingCodeSet";
import { useApp } from "../../../store/useApp";
import { askParams } from "../../overlays/ParamDialog";

const THESE = "The selected column(s)";
const ALL = "Every column of the sheet";

const count = (ds: Dataset, cols: readonly number[], numbers: readonly number[]): number =>
  cols.reduce((n, c) => n + ds.data.values.reduce((m, row) => m + (numbers.includes(row[c]) ? 1 : 0), 0), 0);

export async function missingCodeDialog(ds: Dataset, targets: readonly number[]): Promise<void> {
  noteDialog("Missing-value code", ds, targets, missingCodeDialog);
  const here = targets.filter((c) => c >= 0);
  const now = here.length ? codesOf(ds.columnProps, here[0]) : { numbers: [], words: [] };
  const shown = [...now.numbers, ...now.words].join(", ");
  const scope = (v: Record<string, unknown>) => (v.scope === ALL ? codeColumns(ds) : here);
  const p = await askParams(
    "Missing-value code",
    [
      { key: "codes", label: "Codes", type: "text", default: shown, placeholder: "-9999, NA", hint: "Numbers or words that mean no value, separated by a comma and a space, or by a semicolon; 99,999 is one number; empty removes them", preview: (v) => {
        const r = parseCodes(String(v.codes ?? ""));
        if (r.error) return r.error;
        const nums = r.codes.filter((c): c is number => typeof c === "number");
        const words = r.codes.filter((c): c is string => typeof c === "string");
        const text = scope(v).filter((c) => columnTypeOf(ds, c) !== "number").length;
        return `${r.codes.length ? `Read as ${describeCodes(r.codes)}: ` : ""}${count(ds, scope(v), nums)} cell${count(ds, scope(v), nums) === 1 ? "" : "s"} would be missing${words.length ? `; "${words.join('", "')}" is read as missing in text columns${text ? "" : " (none here)"}` : ""}`;
      } },
      ...(here.length ? [{ key: "scope", label: "Apply to", type: "select" as const, options: [THESE, ALL], default: THESE }] : []),
    ],
    { confirmLabel: "Apply", message: "A cell holding the code is left out of every plot, fit, statistic and formula; the number stays in the sheet, greyed, and comes back when the code is removed." },
  );
  if (!p) return;
  const r = parseCodes(String(p.codes ?? ""));
  if (r.error) return void useApp.setState({ status: `missing-value code not set: ${r.error}` });
  setMissingCodes(ds.id, scope(p).length ? scope(p) : codeColumns(ds), r.codes);
}
