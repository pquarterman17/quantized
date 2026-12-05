// Errors travel (worksheet audit W19): a formula that reads a cell holding an error IS that error, with the reason naming the
// cell it came from, so `=sum(A1:A3)` over a `#DIV/0` cell shows `#DIV/0` and never a partial sum. A plainly blank cell is not
// an error: it stays missing, by the column formulas' own rule. The error text is `#KIND — reason` where it arose and
// `#KIND — from A2: reason` where it was passed on (the origin is kept, never a chain).

import { channelLetter } from "./formula";

/** The error cells of one worksheet, found by column and row range. Keys are `col:row`, as `Dataset.cellFormulaErrors`. */
export class ErrorIndex {
  private readonly byCol = new Map<number, Map<number, string>>();

  constructor(record?: Readonly<Record<string, string>>) {
    for (const [k, v] of Object.entries(record ?? {})) this.set(k, v);
  }

  set(key: string, why: string): void {
    const m = /^(\d+):(\d+)$/.exec(key); // the "*" entry (a whole sheet) is not a cell
    if (!m) return;
    const col = Number(m[1]);
    let rows = this.byCol.get(col);
    if (!rows) this.byCol.set(col, (rows = new Map()));
    rows.set(Number(m[2]), why);
  }

  /** The first (lowest row) error cell of column `col` between rows `r1` and `r2`, or undefined. */
  first(col: number, r1: number, r2: number): { row: number; why: string } | undefined {
    const rows = this.byCol.get(col);
    if (!rows || rows.size === 0) return undefined;
    let best: { row: number; why: string } | undefined;
    if (r2 - r1 + 1 <= rows.size) {
      for (let r = r1; r <= r2; r++) {
        const why = rows.get(r);
        if (why !== undefined) return { row: r, why };
      }
      return undefined;
    }
    for (const [row, why] of rows) if (row >= r1 && row <= r2 && (!best || row < best.row)) best = { row, why };
    return best;
  }

  /** The columns holding any error cell. */
  columns(): number[] {
    return [...this.byCol].filter(([, rows]) => rows.size > 0).map(([c]) => c);
  }

  /** Every error cell of column `col`, as row numbers. */
  rowsOf(col: number): number[] {
    return [...(this.byCol.get(col)?.keys() ?? [])];
  }
}

const FROM = /^(#[A-Z/0]+) — from (.+?): ([\s\S]*)$/;
const KIND = /^(#[A-Z/0]+)/;

/** The error a formula becomes when it reads the error `why` found at `addr` (`A2`, or `Sheet!A2` for another worksheet). */
export function passedOn(addr: string, why: string, sheet?: string): string {
  const from = FROM.exec(why);
  const kind = KIND.exec(why)?.[1] ?? "#NAME";
  if (from) return `${kind} — from ${sheet ? sheet + "!" : ""}${from[2]}: ${from[3]}`;
  return `${kind} — from ${sheet ? sheet + "!" : ""}${addr}: ${why.replace(/^#[A-Z/0]+\s*—?\s*/, "")}`;
}

/** The address of a cell as the row header and column header show it. */
export const addressOf = (col: number, row: number): string => `${col < 0 ? "x" : channelLetter(col)}${row + 1}`;
