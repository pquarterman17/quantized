// The Curve Fit result as graph-annotation text (pure).
//
// The equation, parameters with their uncertainty, R² and N are joined with
// "; " and broken into lines of at most LINE_MAX characters (the note is a text
// box, so line breaks are kept on screen and in the export). Two formats:
//   * "plain": Unicode text ("(5.4 ± 1.4)×10⁻¹³");
//   * "latex": strict mathtext segments (`$A=1.2\pm0.1$`), the subset
//     lib/richtext.ts renders on screen and matplotlib renders in the vector
//     export. Every latex result is run through the screen parser; anything it
//     rejects falls back to plain with a note (never half-markup).
// Number rules are lib/fitValueFormat.ts's (PDG error rounding) when digits is
// 0 ("auto"); otherwise `digits` significant figures on value and error.

import type { FitResultInput } from "../../../lib/fitResultView";
import { paramUnit } from "../../../lib/fitParamUnits";
import { fmtR2, roundToError, sigFigs, timesTen } from "../../../lib/fitValueFormat";
import type { FitAnnotationOptions } from "../../../lib/fitAnnotationOptions";
import { illDetermined, illDeterminedMessage, heldOrTied } from "../../../lib/fitIllDetermined";
import { parseRichText } from "../../../lib/richtext";
import { FIT_MODEL_EXPRS } from "../../../lib/derivedFitModels";
import { equationPlain, equationTex, latexName } from "./fitEquationText";

export interface FitAnnotationText {
  text: string;
  /** Why the requested format was not used, or null. */
  note: string | null;
}

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const SEP = ";  ";

const sig = (x: number, n: number): string => {
  const s = x.toPrecision(n);
  return s.includes("e") ? String(Number(s)) : s;
};

interface Pair { value: string; error: string | null; mag: number }

/** Value (and error) text at `digits` sig figs (0 = auto); mag = shared power of ten. */
function pairOf(v: number, e: unknown, digits: number): Pair {
  if (!fin(e) || e <= 0) {
    return { value: digits > 0 ? sig(v, digits) : sigFigs(v, 4), error: null, mag: 0 };
  }
  if (digits <= 0) {
    const r = roundToError(v, e);
    if (r) return { value: r.value, error: r.error, mag: r.mag };
    return { value: sigFigs(v, 4), error: null, mag: 0 };
  }
  const top = Math.max(Math.abs(v), e);
  const mag = top !== 0 && (top < 1e-3 || top >= 1e5) ? Math.floor(Math.log10(top)) : 0;
  return { value: sig(v / 10 ** mag, digits), error: sig(e / 10 ** mag, digits), mag };
}

/** "1.2e-5" (sigFigs style) as mathtext "1.2\times10^{-5}". */
const texNum = (s: string): string => {
  const m = /^(.*?)e([+-]?\d+)$/.exec(s);
  return m ? `${m[1]}\\times10^{${Number(m[2])}}` : s;
};

function plainValue(p: Pair): string {
  const body = p.error === null ? p.value : `${p.value} ± ${p.error}`;
  return p.mag === 0 || p.error === null ? body : `(${body})${timesTen(p.mag)}`;
}
function texValue(p: Pair): string {
  if (p.error === null) return texNum(p.value);
  const body = `${texNum(p.value)}\\pm${texNum(p.error)}`;
  return p.mag === 0 ? body : `(${body})\\times10^{${p.mag}}`;
}

function r2Text(r2: unknown, digits: number): string | null {
  if (!fin(r2)) return null;
  if (digits <= 0) return fmtR2(r2);
  const s = sig(r2, digits);
  return Number(s) >= 1 && r2 < 1 ? fmtR2(r2) : s;
}
function r2Tex(s: string): string {
  if (s.startsWith("≈1")) return "R^2\\approx1";
  if (s.startsWith("1 −")) return `R^2=1-${texNum(s.slice(3).trim())}`;
  return `R^2=${texNum(s)}`;
}

/** Make `$` literal in rich text. The label grammar (lib/richtext.ts, and
 *  matplotlib's) has no backslash escape: a backslash only marks the `$` right
 *  after it as literal, and is otherwise printed as-is. So escaping `$` alone is
 *  complete; doubling backslashes would print them twice. Pinned by "user text
 *  cannot open a math region" in fitAnnotationText.test.ts. */
function escapeDollars(text: string): string {
  return text.split("$").join("\\$");
}

/** Visible width of a part: LaTeX markup (`$`, `\\pm`, braces) takes no room. */
const visibleLen = (s: string): number => s.replace(/\\[a-zA-Z]+/g, "x").replace(/[${}^_\\]/g, "").length;
/** Widest line of a result label, in characters: a longer one runs off a small figure. */
const LINE_MAX = 70;
/** The wraps "Add to graph" tries, widest first (0 = one term per line): see lib/fitLabelWrap.ts. */
export const LABEL_WRAPS: readonly number[] = [LINE_MAX, 50, 36, 0];

/** "y = y0 + A·exp(-x)" over two lines ("y = y0 +" / "A·exp(-x)") when `text` is an equation with a top-level " + ". */
function splitEquation(text: string): string {
  if (!text.startsWith("y = ")) return text;
  let depth = 0;
  for (let i = 0; i < text.length - 3; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (depth === 0 && i > 4 && text.startsWith(" + ", i)) return `${text.slice(0, i + 2)}\n${text.slice(i + 3)}`;
  }
  return text;
}

/** The parts joined with "; ", broken into lines no wider than LINE_MAX (a
 *  part is never split). A fit with few parameters stays one line. */
function packLines(parts: string[], lineMax: number, tex: boolean): string {
  // One term per line, and a plain-text equation over two lines (at its first top-level "+"): the narrowest label.
  if (lineMax <= 0) return (tex ? parts : parts.map((p, k) => (k === 0 ? splitEquation(p) : p))).join("\n");
  const lines: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur !== "" && visibleLen(cur) + SEP.length + visibleLen(p) > lineMax) { lines.push(cur); cur = p; }
    else cur = cur === "" ? p : `${cur}${SEP}${p}`;
  }
  if (cur !== "") lines.push(cur);
  return lines.join("\n");
}

function build(i: FitResultInput, o: FitAnnotationOptions, tex: boolean, notes: string[], lineMax: number, compact: boolean): string | null {
  const params = Array.isArray(i.result.params) ? (i.result.params as unknown[]) : [];
  const errors = Array.isArray(i.result.errors) ? (i.result.errors as unknown[]) : [];
  const parts: string[] = [];
  const math = (s: string) => `$${s}$`;
  const ill = illDetermined(params, errors, i.result.covar, heldOrTied(i.fixed, i.result.constraints), i.yspan ?? null);
  const bad = new Set(ill.undetermined);
  if (bad.size > 0) notes.push(`${illDeterminedMessage(i.names, ill)} The graph text marks them "undetermined".`);
  if (o.equation) {
    if (!tex) parts.push(equationPlain(i.model, i.names));
    else {
      const eq = equationTex(i.model, i.names);
      if (eq !== null && parseRichText(`$y=${eq}$`).ok) parts.push(math(`y=${eq}`));
      else {
        // Only the equation falls back (to the model's name); parameters stay LaTeX.
        parts.push(escapeDollars(`y = ${i.model}(x)`));
        if (Object.hasOwn(FIT_MODEL_EXPRS, i.model)) notes.push("The equation cannot be written as LaTeX here; the model name is shown instead.");
      }
    }
  }
  for (let k = 0; !compact && k < params.length; k++) { // compact: the results table prints the parameters
    const v = params[k];
    if (!fin(v)) continue;
    const name = i.names[k] ?? `p${k}`;
    const held = i.fixed?.[k] === true;
    const pair = pairOf(v, held ? null : errors[k], o.digits);
    const und = bad.has(k);
    const unit = o.units ? paramUnit(i.model, name, i.xUnit, i.yUnit) : null;
    if (!tex) {
      parts.push(`${name} = ${plainValue(pair)}${held ? " (fixed)" : ""}${und ? " (undetermined)" : ""}${unit ? ` ${unit}` : ""}`);
      continue;
    }
    const nm = latexName(name);
    if (nm === null) return null;
    parts.push(math(`${nm}=${texValue(pair)}${held ? "\\ (\\mathrm{fixed})" : ""}${und ? "\\ (\\mathrm{undetermined})" : ""}${unit ? `\\ \\mathrm{${unit}}` : ""}`));
  }
  if (o.r2) {
    const s = r2Text(i.result.R2, o.digits);
    if (s !== null) parts.push(tex ? math(r2Tex(s)) : `R² = ${s}`);
  }
  if (o.n && !compact && fin(i.result.nPoints)) parts.push(tex ? math(`N=${i.result.nPoints}`) : `N = ${i.result.nPoints}`);
  return packLines(parts, lineMax, tex);
}

/** The annotation text for a fit result. `compact` (a results table is on the graph) keeps only the equation and R². Never throws; a latex request that the
 *  screen parser rejects returns the plain text and says why in `note`. */
export function buildFitAnnotationText(input: FitResultInput, opts: FitAnnotationOptions, lineMax: number = LINE_MAX, compact = false): FitAnnotationText {
  const escape = escapeDollars;
  if (opts.format === "latex") {
    const notes: string[] = [];
    const t = build(input, opts, true, notes, lineMax, compact);
    if (t !== null && parseRichText(t).ok) return { text: t, note: notes.join(" ") || null };
    const plainNotes: string[] = [];
    const plain = build(input, { ...opts, format: "plain" }, false, plainNotes, lineMax, compact) ?? "";
    return { text: escape(plain), note: ["LaTeX is not available for these parameter names or units; plain text is used.", ...plainNotes].join(" ") };
  }
  const notes: string[] = [];
  const text = build(input, opts, false, notes, lineMax, compact) ?? "";
  return { text: escape(text), note: notes.join(" ") || null };
}

/** Marker appended to a withheld (out-of-date) annotation. */
export const OUT_OF_DATE_SUFFIX = "  (out of date)";
