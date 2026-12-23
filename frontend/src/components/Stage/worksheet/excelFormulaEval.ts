// What Excel gives for a formula of the export's closed grammar (worksheetFormulasWire.ts), worked out from the cells the
// file will hold: numbers, references, `+ - * / ^`, parentheses, SUM AVERAGE MIN MAX ABS SQRT EXP SIN COS TAN. Excel's own
// rules, not the app's: unary minus binds tighter than ^, ^ groups to the left, 0^0 is an error. The caller compares the
// number with the worksheet's and keeps the value when they differ. Null = "not a number we can vouch for": an error in
// Excel, text outside the grammar (io/table_export_formulas.py accepts the same tokens), a step outside Excel's number
// range, or a difference that loses so many digits that Excel, which snaps it to 0, may answer otherwise. Pure.

const TOKEN = /\s*(?:(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?|([A-Z]+)(?=\()|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([-+*/^(),]))/y;
/** Excel's SIN, COS and TAN answer #NUM! from here on. */
const TRIG_LIMIT = 2 ** 27;
/** The smallest normal double: Excel has no smaller number and reads one as 0. */
const TINY = 2.2250738585072014e-308;
/** Results that agree to this share of their size are the same number: the same doubles through a few rounded steps. */
export const FORMULA_TOLERANCE = 1e-12;
/** Excel sets a sum or difference to 0 near 2^-49 of its terms; refuse well before that. */
const CANCELLED = 2 ** -44;
const MAX_DEPTH = 60; // Excel nests 64 levels

/** The numbers of one reference: a single cell, or a range top to bottom (an address with its `$` marks as written). */
export type ReadCells = (from: string, to?: string) => readonly number[];

class NotANumber extends Error {}
const fail = (): never => {
  throw new NotANumber();
};

/** A step's result, when Excel can hold it. */
function held(v: number): number {
  return Number.isFinite(v) && (v === 0 || Math.abs(v) >= TINY) ? v : fail();
}

function add(a: number, b: number): number {
  const v = held(a + b);
  return v !== 0 && Math.abs(v) < CANCELLED * Math.max(Math.abs(a), Math.abs(b)) ? fail() : v;
}

/** The sum left to right, when it does not depend on how carefully it is added up (spreadsheets differ there). */
function sum(xs: readonly number[]): number {
  let s = 0;
  let lost = 0;
  for (const x of xs) {
    const t = s + x;
    lost += Math.abs(s) >= Math.abs(x) ? s - t + x : x - t + s;
    s = t;
  }
  return Math.abs(lost) <= FORMULA_TOLERANCE * Math.abs(s) ? held(s) : fail();
}

function call(name: string, args: readonly (readonly number[])[]): number {
  const all = args.flat();
  if (name === "SUM") return sum(all);
  if (name === "AVERAGE") return held(sum(all) / all.length);
  if (name === "MIN") return all.reduce((a, b) => Math.min(a, b));
  if (name === "MAX") return all.reduce((a, b) => Math.max(a, b));
  if (all.length !== 1) return fail();
  const v = all[0];
  if (name === "ABS") return Math.abs(v);
  if (name === "SQRT") return held(Math.sqrt(v));
  if (name === "EXP") return held(Math.exp(v));
  if (Math.abs(v) >= TRIG_LIMIT) return fail();
  return name === "SIN" ? held(Math.sin(v)) : name === "COS" ? held(Math.cos(v)) : name === "TAN" ? held(Math.tan(v)) : fail();
}

/** The number Excel computes for `text` ("=B1*2"), or null. */
export function excelResult(text: string, read: ReadCells): number | null {
  const tokens: RegExpExecArray[] = [];
  const body = text.slice(1).trimEnd();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < body.length) {
    const m = TOKEN.exec(body);
    if (!m) return null;
    tokens.push(m);
  }
  let at = 0;
  let depth = 0;
  const is = (op: string): boolean => tokens[at]?.[5] === op;
  const take = (op: string): boolean => is(op) && ++at > 0;

  const primary = (): number => {
    if (++depth > MAX_DEPTH) return fail();
    const t = tokens[at++] ?? fail();
    let v: number;
    if (t[1]) v = t[2] ? fail() : (read(t[1])[0] ?? fail()); // a bare range is an array in Excel
    else if (t[4]) v = held(Number(t[4]));
    else if (t[5] === "(") {
      v = expr();
      if (!take(")")) fail();
    } else if (t[3] && take("(")) {
      const args: (readonly number[])[] = [];
      do {
        const r = tokens[at];
        const alone = r?.[2] && [",", ")"].includes(tokens[at + 1]?.[5] ?? "");
        args.push(alone ? (at++, read(r[1], r[2])) : [expr()]);
      } while (take(","));
      if (!take(")")) fail();
      v = call(t[3], args);
    } else v = fail();
    depth--;
    return v;
  };
  const unary = (): number => {
    let sign = 1;
    while (is("-") || is("+")) if (tokens[at++][5] === "-") sign = -sign;
    return sign * primary();
  };
  const power = (): number => {
    let v = unary();
    while (take("^")) {
      const e = unary();
      v = v === 0 && e === 0 ? fail() : held(v ** e);
    }
    return v;
  };
  const term = (): number => {
    let v = power();
    for (;;) {
      const times = take("*");
      if (!times && !take("/")) return v;
      const f = power();
      const next = held(times ? v * f : v / f);
      if (next === 0 && v !== 0 && f !== 0) return fail(); // too small for any double
      v = next;
    }
  };
  const expr = (): number => {
    let v = term();
    for (;;) {
      if (take("+")) v = add(v, term());
      else if (take("-")) v = add(v, -term());
      else return v;
    }
  };
  try {
    const v = expr();
    return at === tokens.length ? v : null;
  } catch (e) {
    if (e instanceof NotANumber) return null;
    throw e;
  }
}
