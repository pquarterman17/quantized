// The group brackets of a two-tier category axis on the canvas (plan item 53, S24): one bracket per outer level, its ends turned up
// toward the labels, the level's name under it. The span rule is `lib/tierBrackets` (the export's twin: `calc/figure_tier_brackets.py`,
// pinned by `tests/fixtures/wire/tier_brackets.json`); 1 screen px reads as 1 export pt for the line and its tips.
import { tierBracketSpans } from "../../lib/tierBrackets";

export const BRACKET_TIP = 4;
/** Gap from a bracket's line to the top of the level's name. */
export const BRACKET_GAP = 3;

/** Draw the brackets with the line at `y`; `centers` are the slot centres (px) and `pitch` the slot spacing (px). */
export function drawTierBrackets(
  ctx: CanvasRenderingContext2D,
  centers: readonly number[],
  runs: readonly { first: number; last: number }[],
  pitch: number,
  y: number,
  colour: string,
): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [lo, hi] of tierBracketSpans(centers, runs, pitch)) {
    ctx.moveTo(lo, y - BRACKET_TIP);
    ctx.lineTo(lo, y);
    ctx.lineTo(hi, y);
    ctx.lineTo(hi, y - BRACKET_TIP);
  }
  ctx.stroke();
}
