/** Split a long file/dataset name so the END stays visible when the row is too
 *  narrow: `sample_000_T100K.csv` ... `sample_019_T290K.csv` all truncate to the
 *  same "sample_0…" under a plain end-ellipsis, which leaves the one part that
 *  tells the rows apart (the temperature, the run letter, the extension) hidden.
 *  The tail starts at a separator (`_ - . space`, never a decimal point) so a token is never cut in half
 *  and is kept to at most {@link TAIL_MAX} characters. A sheet of a file
 *  (`scan.jdx:Spectrum 2`) keeps its own name, not the file's extension. A name shorter than
 *  {@link SPLIT_MIN} is returned whole (it fits any usable Library width). */
/** A file extension at the end of a name, for `name.replace(EXTENSION, "")`. Never a
 *  decimal point: "R²=0.99986" and "run_1.5K" keep their digits. No spaces, at most
 *  ten characters, so "0.5 mm film" or "no. 3 (overlay)" is not an extension either. */
export const EXTENSION = /(?!(?<=\d)\.\d)\.[^.\s/\\]{1,10}$/;

export const SPLIT_MIN = 24;
export const TAIL_MAX = 16;
const TAIL_MIN = 8;
const BRACKET_MIN = 12;
const DECIMAL_POINT = /^\d\.\d/;

export function splitNameTail(name: string): { head: string; tail: string } {
  // "Book (Cooling)" differs from its sibling sheets only inside the brackets, and a tree
  // row is narrow enough to cut even a short name: keep the bracket whole.
  const bracket = name.endsWith(")") ? name.lastIndexOf(" (") : -1;
  if (bracket > 0 && name.length >= BRACKET_MIN && name.length - bracket <= TAIL_MAX) return { head: name.slice(0, bracket), tail: name.slice(bracket) };
  if (name.length < SPLIT_MIN) return { head: name, tail: "" };
  const limit = name.length - TAIL_MAX;
  const sheet = name.lastIndexOf(":");
  if (sheet > 0 && sheet >= limit && sheet < name.length - 1) return { head: name.slice(0, sheet), tail: name.slice(sheet) };
  let cut = -1;
  // Earliest separator that leaves a tail of at most TAIL_MAX characters.
  for (let i = Math.max(1, limit); i < name.length - TAIL_MIN + 1; i++) {
    if (/[_\- ]/.test(name[i]!) || (name[i] === "." && !DECIMAL_POINT.test(name.slice(i - 1, i + 2)))) { cut = i; break; }
  }
  if (cut < 0) cut = name.length - TAIL_MIN;
  return { head: name.slice(0, cut), tail: name.slice(cut) };
}
