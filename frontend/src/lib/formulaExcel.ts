// Where the app's functions and Excel's part ways, and what a TYPED formula is
// refused for. Two rules:
//
//  - a name typed in another case (`LOG(`, Excel's habit) is respelled only if
//    the app's function gives Excel's result for the same arguments; a name in
//    EXCEL_DIFFERS is refused with its line instead;
//  - more arguments than a function takes are refused, in any spelling (the
//    element-wise functions would silently ignore them).
//
// Only what is being typed is checked: formulas already saved evaluate as they
// always did. formulaExcel.test.ts holds the whole table, function by
// function. calc/column_formula_names.py is the server's twin.

const DATE = (name: string): string =>
  `${name.toUpperCase()} reads a day number in Excel: here a date is seconds since 1970, so type ${name}(…)`;

/** App functions whose Excel namesake gives another result, by the app's name. */
export const EXCEL_DIFFERS: Readonly<Record<string, string>> = {
  log: "LOG(x) is base 10 in Excel: type log10(x), or log(x) for the natural logarithm",
  atan2: "ATAN2 takes x first in Excel: here it is atan2(y, x)",
  floor: "FLOOR(x, step) rounds to a multiple in Excel: type floor(round(x / step, 9)) * step, or floor(x) for a whole number",
  round: "ROUND takes halves away from zero in Excel: round(x, n) here takes them to the even digit",
  percentile: "PERCENTILE takes 0 to 1 in Excel: type percentile(A, p) with p from 0 to 100",
  tinv: "TINV is two-tailed in Excel: for TINV(p, df) type tinv(1 - p / 2, df)",
  finv: "FINV takes the upper tail in Excel: for FINV(p, d1, d2) type finv(1 - p, d1, d2)",
  norminv: "NORMINV takes a mean and a standard deviation in Excel: type mean + sd * norminv(p)",
  besselj: "BESSELJ takes x first in Excel: here it is besselj(n, x)",
  bessely: "BESSELY takes x first in Excel: here it is bessely(n, x)",
  slope: "SLOPE takes y first in Excel: here it is slope(x, y)",
  intercept: "INTERCEPT takes y first in Excel: here it is intercept(x, y)",
  mode: "MODE takes the first of tied values in Excel: mode(A) here takes the smallest",
  find: "FIND takes the text to look for first in Excel: here it is find(text, sought)",
  trim: "TRIM also collapses inner spaces in Excel: trim(s) here only trims the ends",
  replace: "REPLACE replaces by position in Excel: replace(s, old, new) here replaces every occurrence of old",
  sheet: 'SHEET gives a sheet number in Excel: here sheet("name", A) reads a column of another worksheet',
  year: DATE("year"),
  month: DATE("month"),
  day: DATE("day"),
  hour: DATE("hour"),
  minute: DATE("minute"),
  second: DATE("second"),
  weekday: DATE("weekday"),
  weeknum: DATE("weeknum"),
  datedif: DATE("datedif"),
};

const upTo = (n: number, names: string): [string, number][] => names.split(" ").map((name) => [name, n]);

/** The most arguments of the element-wise functions, which ignore what follows.
 *  The other forms (row, aggregate, text, lookup …) refuse extras themselves;
 *  min, max, hypot, choose and the row statistics take any number. */
export const MAX_ARGS: ReadonlyMap<string, number> = new Map([
  ...upTo(1, "sin cos tan asin acos atan arcsin arccos arctan sinh cosh tanh exp log ln log10 log2 sqrt abs sign erf erfc gamma lgamma"),
  ...upTo(1, "year month day hour minute second weekday dayofyear quarter norminv re real im imag arg angle conj"),
  ...upTo(1, "sinc todb fromdb degrees radians trunc fact isnan cbrt expm1 log1p erfinv erfcinv digamma"),
  ...upTo(2, "atan2 floor ceil pow round normcdf tpdf tinv chi2pdf chi2inv exppdf expinv poisspdf poisscdf"),
  ...upTo(2, "heaviside mod combin permut gcd lcm ifnan beta lbeta besselj bessely"),
  ...upTo(3, "weeknum normpdf tcdf chi2cdf fpdf finv gampdf gaminv betapdf betainv lognpdf logninv wblpdf wblinv expcdf"),
  ...upTo(3, "binopdf binocdf clamp between wrap"),
  ...upTo(4, "fcdf gamcdf betacdf logncdf wblcdf"),
  ...upTo(6, "make_date"),
]);

const CONDITIONAL = new Set(["sumif", "countif", "averageif", "maxifs", "minifs"]);

/** The line for a mis-cased name of a function that differs from Excel's. */
function differs(name: string): string | undefined {
  const key = name.toLowerCase();
  return name !== key && Object.hasOwn(EXCEL_DIFFERS, key) ? EXCEL_DIFFERS[key] : undefined;
}

interface Call {
  name: string;
  /** Arguments written, whether one holds a `*` or `?` in quotes, and whether one is a quoted `<>` condition. */
  args: number;
  wildcard: boolean;
  notEqual: boolean;
}

/** Every call of `expr`, read without the tokenizer (a cell formula's `Sheet!A1` is not in its language). */
function calls(expr: string): Call[] {
  const out: Call[] = [];
  const open: (Call | null)[] = []; // one per open bracket; null: not a call
  const part = /("[^"]*"?|'[^']*'?)|([A-Za-z_]\w*)[ \t]*\(|([([])|([)\]])|(,)|([^\s])/g;
  for (const m of expr.matchAll(part)) {
    const [, quoted, name, bracket, close, comma] = m;
    const call = open[open.length - 1];
    if (close) {
      const done = open.pop();
      if (done) out.push(done);
      continue;
    }
    if (comma) {
      if (call) call.args++;
      continue;
    }
    if (call && call.args === 0) call.args = 1;
    if (quoted && /[*?]/.test(quoted)) for (const c of open) if (c) c.wildcard = true;
    if (quoted && call && /^.\s*<>/.test(quoted)) call.notEqual = true;
    if (name) open.push({ name, args: 0, wildcard: false, notEqual: false });
    else if (bracket) open.push(null);
  }
  return out;
}

/** Why the formula being typed is refused, in one line, or null. */
export function typedFormulaProblem(expr: string): string | null {
  for (const { name, args, wildcard, notEqual } of calls(expr)) {
    const line = differs(name);
    if (line) return line;
    const key = name.toLowerCase();
    const most = MAX_ARGS.get(key);
    if (most !== undefined && args > most) return `${key}() takes ${most === 1 ? "one argument" : `at most ${most} arguments`} here, not ${args}`;
    if (name !== key && wildcard && CONDITIONAL.has(key)) return `${name}() has no wildcards here: * and ? are read as they are written`;
    if (name !== key && notEqual && CONDITIONAL.has(key)) return `${name}() with "<>" counts blank cells in Excel: type ${key}(…) to leave blanks out`;
  }
  return null;
}

/** As `typedFormulaProblem`, for pasted text: only what is spelled as another program writes it (the app's own stored formulas pass). */
export const pastedFormulaProblem = (expr: string): string | null =>
  calls(expr).some((c) => c.name !== c.name.toLowerCase()) ? typedFormulaProblem(expr) : null;
