// A fit model's plain formula ("y0 + A1*exp(-x/t1)") as the app's rich-label
// markup ($...$, lib/richtext). Returns null for a formula written as words, or
// one the label parser cannot draw: the caller then shows the plain text.

import { parseRichText } from "./richtext";

const FUNCTIONS = new Set(["exp", "ln", "log10", "sin", "cos", "tanh", "coth", "atan", "abs", "sign", "erfc"]);
const GREEK: Record<string, string> = { pi: "\\pi ", mu: "\\mu ", gamma: "\\gamma ", theta: "\\theta " };
const SUB_DIGITS: Record<string, string> = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "ₐ": "a" };

const TOKEN = /[\p{L}][\p{L}\p{N}_₀-₉ₐ]*|\d+(?:\.\d+)?(?:e-?\d+)?|\s+|./gu;

function identifier(word: string): string {
  if (FUNCTIONS.has(word)) return `\\mathrm{${word}}`;
  const plain = word.replace(/[₀-₃ₐ]/g, (c) => `_${SUB_DIGITS[c]}`);
  const [head, ...subs] = plain.split("_");
  const m = /^(\D+?)(\d*)$/.exec(head);
  const [stem, digits] = m ? [m[1], m[2]] : [head, ""];
  const base = GREEK[stem] ?? (stem.length > 2 ? `\\mathrm{${stem}}` : stem);
  const sub = [digits, ...subs].filter(Boolean).join(",");
  return sub ? `${base}_{${sub}}` : base;
}

/** Index of the ")" closing the "(" at `open`, or -1. */
function closing(tokens: readonly string[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i] === "(") depth++;
    else if (tokens[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

function convert(tokens: readonly string[]): string {
  let out = "";
  let operand = false; // the previous token ends a value, so + and - are binary
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^\s+$/.test(t)) continue;
    if (t === "^" || (t === "sqrt" && tokens[i + 1] === "(")) {
      // The exponent (or radicand) is one value or one bracketed group.
      let at = i + 1;
      const sign = tokens[at] === "-" ? (at++, "-") : "";
      const end = tokens[at] === "(" ? closing(tokens, at) : at;
      if (end < 0) return out + t;
      const body = tokens[at] === "(" ? convert(tokens.slice(at + 1, end)) : convert([tokens[at]]);
      out += t === "^" ? `^{${sign}${body}}` : `\\sqrt{${body}}`;
      i = end;
      operand = true;
      continue;
    }
    if (t === "*") out += "\\cdot ";
    else if ((t === "+" || t === "-" || t === "=") && operand) out += `\\,${t}\\,`;
    else if (t === ",") out += ",\\ \\ ";
    else out += /^\p{L}/u.test(t) ? identifier(t) : t;
    operand = !["*", "+", "-", "=", "/", "(", ",", "^"].includes(t);
  }
  return out;
}

export function formulaMarkup(formula: string): string | null {
  // Words in a row ("below xc") or a symbol the label parser has no glyph for.
  if (!formula || /[A-Za-z]{2,} +[A-Za-z]|[;'∫:]/.test(formula)) return null;
  const markup = `$${convert(formula.match(TOKEN) ?? [])}$`;
  return parseRichText(markup).ok ? markup : null;
}
