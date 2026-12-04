// Changing a column's type (W13): the reading rule for text that should be a number, and the plan of what a change does
// to every cell BEFORE anything is written, so the dialog can list what would be lost and ask.
//
// THE RULE for reading a text cell as a number (`readNumberText`), the same for Text > Number, Text > Text and numbers,
// and what a Text and numbers column reads while typing and pasting:
//   - leading and trailing spaces (and non-breaking spaces) are ignored; inner spaces are not allowed ("1 234" is text);
//   - an empty cell stays empty (blank, not lost);
//   - the decimal mark is the dot, or the comma when the user picks it: with the dot "1,5" is NOT a number and "1,500"
//     is 1500 (a comma followed by exactly three digits groups thousands); with the comma "1,5" is 1.5, "1.234,5" is
//     1234.5 and "1.500" is 1500. "1.234,5" is text under the dot rule, never a guess;
//   - an exponent is read ("1e3", "1E-3", and Fortran "1D3"); a sign is read; hex ("0x10") and a Unicode minus are not;
//   - leading zeros ("007") read as 7 but the text would change: Text > Number lists them (the cell shows "7"); a Text
//     and numbers column keeps such a cell as TEXT, so an identifier is never turned into a number by typing it;
//   - "NaN" and "inf" ("Infinity") are not numbers a cell can hold: they are listed, and become missing;
//   - a text equal to one of the column's missing-value codes ("NA") is missing by the user's own rule: not listed.

/** Which character is the decimal mark when text is read as numbers. */
export type DecimalMark = "." | ",";

export type NumberRead =
  | { kind: "blank" }
  | { kind: "number"; value: number; zeros?: true }
  | { kind: "missing" } // equals a missing-value code
  | { kind: "lost"; reason: string };

const NONFINITE = /^[+-]?(nan|inf|infinity)$/i;
const MANTISSA: Record<DecimalMark, string> = {
  ".": "(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d*)?|\\.\\d+",
  ",": "(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d*)?|,\\d+",
};
const FORM: Record<DecimalMark, RegExp> = {
  ".": new RegExp(`^[+-]?(?:${MANTISSA["."]})(?:[eEdD][+-]?\\d+)?$`),
  ",": new RegExp(`^[+-]?(?:${MANTISSA[","]})(?:[eEdD][+-]?\\d+)?$`),
};
const LEADING_ZEROS = /^[+-]?0\d/;

/** Read one text cell. `textCodes`: the column's missing-value codes that are words. */
export function readNumberText(raw: string, mark: DecimalMark = ".", textCodes: readonly string[] = []): NumberRead {
  const text = raw.trim();
  if (text === "") return { kind: "blank" };
  if (textCodes.includes(text)) return { kind: "missing" };
  if (NONFINITE.test(text)) return { kind: "lost", reason: /nan/i.test(text) ? "NaN is not a number a cell can hold" : "an infinite value cannot be stored" };
  if (!FORM[mark].test(text)) {
    const other = mark === "." ? "," : ".";
    const hint = FORM[other].test(text) ? ` (it reads as a number with the decimal ${other === "," ? "comma" : "dot"})` : "";
    return { kind: "lost", reason: `not a number${hint}` };
  }
  const plain = (mark === "." ? text.replace(/,/g, "") : text.replace(/\./g, "").replace(",", ".")).replace(/[dD]/, "e");
  const value = Number(plain);
  if (!Number.isFinite(value)) return { kind: "lost", reason: "too large to store" };
  return LEADING_ZEROS.test(text) ? { kind: "number", value, zeros: true } : { kind: "number", value };
}

/** What a Text and numbers column makes of typed or pasted text: the number, `null` for blank, or the text itself when
 *  it is not a number (a digit string with leading zeros stays text). */
export function readMixedCell(raw: string): { number: number } | { text: string } | null {
  const r = readNumberText(raw);
  if (r.kind === "blank") return null;
  if (r.kind === "number" && !r.zeros) return { number: r.value };
  return { text: raw.trim() };
}

export interface TypePlan {
  /** The numbers to write, one per row, NaN where the cell ends up blank. Only meaningful for a change TO numbers. */
  numbers: number[];
  /** Cells that cannot be numbers: they become missing after a yes. */
  lost: { row: number; shown: string; reason: string }[];
  /** Cells read as a number whose text would change ("007" shows as 7). */
  changed: { row: number; shown: string; becomes: string }[];
  /** Cells read as missing by the column's own codes. */
  codes: number;
}

/** What turning the text cells `texts` (one per row, "" for none) into numbers does. `keep[r]` is a number the cell
 *  already holds (a Text and numbers column), which stays as it is. */
export function planToNumbers(texts: readonly string[], keep: readonly number[] | null, mark: DecimalMark, textCodes: readonly string[] = []): TypePlan {
  const plan: TypePlan = { numbers: [], lost: [], changed: [], codes: 0 };
  for (let row = 0; row < texts.length; row++) {
    const kept = keep?.[row];
    if (kept !== undefined && Number.isFinite(kept) && texts[row] === "") {
      plan.numbers.push(kept);
      continue;
    }
    const r = readNumberText(texts[row], mark, textCodes);
    if (r.kind === "number") {
      plan.numbers.push(r.value);
      if (r.zeros) plan.changed.push({ row, shown: texts[row].trim(), becomes: String(r.value) });
    } else {
      plan.numbers.push(Number.NaN);
      if (r.kind === "lost") plan.lost.push({ row, shown: texts[row].trim(), reason: r.reason });
      else if (r.kind === "missing") plan.codes += 1;
    }
  }
  return plan;
}
