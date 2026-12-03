// How long category names fit their slot: wrapped, smaller, turned, shortened. The twin of
// `calc.figure_label_fit.fit_category_labels`, pinned by `tests/fixtures/wire/stat_label_fit.json`.
//
// A name is never cut while a plainer way of showing it whole exists. For the labels of one axis, in ONE unit (`measure`,
// `pitch` and `lineHeight`: px on the canvas, pt in the figure), the order is:
//   1. every name no wider than its slot stays upright, whole;
//   2. else every name is broken at its WORD breaks into lines no wider than the slot, at most `MAX_LINES` of them (a word
//      wider than the slot cannot be broken);
//   3. else the same at a smaller size (`LABEL_SCALES`, never under its last share);
//   4. else turned: 45 degrees when the pitch keeps 45-degree lines a line height apart, 90 below that;
//   5. the painter shortens what still does not fit (an ellipsis), none dropped.
// An explicit rotation or wrap of the user is never overridden.

/** Lines a wrapped name may take. */
export const MAX_LINES = 3;
/** The shares of the tick font a long name may be drawn at; the last is the least readable one. */
export const LABEL_SCALES = [1, 0.9, 0.8, 0.75] as const;

/** `text` broken at its word breaks into lines no wider than `width` (as `measure`), or null when one word is wider or more than
 *  `maxLines` lines are needed. A `$...$` span (a closed pair) is one word. Never cuts a word. */
export function wrapToWidth(
  text: string, measure: (t: string) => number, width: number, maxLines = MAX_LINES,
): string[] | null {
  const lines: string[] = [];
  let cur = "";
  for (const word of wordsKeepMath(text)) {
    if (!word) continue;
    if (measure(word) > width) return null;
    const trial = cur ? `${cur} ${word}` : word;
    if (cur && measure(trial) > width) {
      lines.push(cur);
      cur = word;
    } else cur = trial;
  }
  if (cur) lines.push(cur);
  if (!lines.length) lines.push("");
  return lines.length <= maxLines ? lines : null;
}

function wordsKeepMath(text: string): string[] {
  if ((text.match(/\$/g)?.length ?? 0) % 2 === 1) return text.split(" ");
  const words: string[] = [];
  let cur = "";
  let math = false;
  for (const ch of text) {
    if (ch === "$") {
      math = !math;
      cur += ch;
    } else if (ch === " " && !math) {
      words.push(cur);
      cur = "";
    } else cur += ch;
  }
  words.push(cur);
  return words;
}

/** How a category axis's labels are drawn: the rotation, whether they are broken to the slot's width (`wrapToWidth` at
 *  `pitch / scale`, which cannot fail for it), and the share of the tick font. */
export interface LabelFit {
  rotation: 0 | 45 | 90;
  wrap: boolean;
  scale: number;
}

export function fitCategoryLabels(
  labels: readonly string[],
  rotation: 0 | 45 | 90,
  wrap: boolean,
  measure: (text: string) => number,
  pitch: number,
  lineHeight: number,
): LabelFit {
  if (rotation !== 0 || wrap) return { rotation, wrap, scale: 1 };
  if (!labels.length || Math.max(0, ...labels.map(measure)) <= pitch) return { rotation: 0, wrap: false, scale: 1 };
  for (const scale of LABEL_SCALES) {
    if (labels.every((l) => wrapToWidth(l, measure, pitch / scale) !== null)) return { rotation: 0, wrap: true, scale };
  }
  return { rotation: pitch >= lineHeight * Math.SQRT2 ? 45 : 90, wrap: false, scale: 1 };
}
