// The CATEGORY axis for the Canvas2D statistical stage: the tick labels under
// each box/violin/strip/bar slot, plus the label-fitting rules they share.
//
// Split out of `statRender.ts` when Group R's nested-label fix pushed that file
// past its line pin. It is a genuine unit rather than a convenient offcut: the
// truncation budget, wrapping, rotation and the nested two-tier layout are one
// decision about how much of a category's name can reach the screen, and this
// is the only painter that makes it.
//
// P2.6 box 1 — the export twin is `calc.figure_category_axis.
// style_category_axis`, fed the same options (`lib/statMarks.axisStyleWire`):
//   * a NESTED axis (every label `A = a / B = b`) is drawn in TWO TIERS — the
//     inner level under each tick, each outer level once, centred under its
//     run, with a separator between runs. (Group R first stacked both halves
//     under every tick, so `lot = 0` repeated under each of its wafers; the
//     second factor still reaches the screen, now without the repetition.)
//   * `wrap` breaks a label into lines (`lib/statMarks.wrapLabel`, the
//     export's `wrap_label` line for line); with it off a label is drawn
//     WHOLE on one line, as the export's tick label is. (It used to be cut
//     at 14 characters on screen only, so two levels sharing their first 13
//     characters read the same on screen while the figure told them
//     apart.) The only cut left is
//     the screen's own canvas cap (`categoryAxisLayout`), which the export —
//     whose `tight_layout` shrinks the axes instead — never needs;
//   * `rotation` (any angle, -90 to 90, counter-clockwise) turns the labels, anchored at their END on the tick (their START when negative),
//     as matplotlib's `ha="right"` + `rotation_mode="anchor"` (45) and
//     centred rotation (90) do;
//   * `fit: "auto"` (the long-label leftover): with neither chosen, a label
//     wider than its slot wraps, or rotates when it cannot wrap — ONE rule
//     (`lib/statMarks.fitCategoryLabels`, the export's `fit_category_labels`,
//     pinned by `tests/fixtures/wire/stat_label_fit.json`), each side over
//     its OWN text metrics and slot pitch (`statLabelMetrics.labelWidth`
//     here: the canvas's `measureText`; matplotlib's renderer there), so a
//     label that would
//     overlap its neighbour in that medium is the one that turns there.
// The axis's DEPTH (`categoryAxisLayout`) is what the plot rect's bottom
// margin is sized from, so the layout, the painter and the click hit-test
// (`statRenderSelection`) cannot disagree about where the plot ends. A
// rotated label's depth is measured from the same text metrics, not
// estimated from its character count.

import { categoryLabelStep, showsLabel } from "../../lib/categoryLabelStep";
import { wrapToWidth } from "../../lib/statLabelFit";
import {
  cellTiers, fitCategoryLabels, LABEL_WRAP_WIDTH, MAX_WRAP_LINES, nestedTiers, wrapLabel, type TierRun,
} from "../../lib/statMarks";
import { labelCharWidth, labelWidth as labelWidth10 } from "./statLabelMetrics";
import { LEGACY_TEXT, figureFont } from "../../lib/niceTicks";
import { axisCaption, axisSide } from "./statAxisPaint";
import { noteDrawnText, textWidth } from "./statTitleHit";
import { bracketNames, bracketNameWidth, bracketPairs } from "../../lib/tierBrackets";
import { BRACKET_GAP, BRACKET_TIP, drawTierBrackets } from "./statTierBrackets";
import { canvasCssWidth, fitNotedCaption } from "./statCaptionFit";
import { drawAxisTable } from "./statAxisTable";
import { tableHint, tableStep, widestCell, type AxisTable } from "../../lib/axisTable";
import type { Rect } from "./statRender";

export { labelWidth } from "./statLabelMetrics";

/** A label's width at `tick` px: the 10 px measure, scaled (the face is monospace). */
const widthAt = (tick: number) => (tick === 10 ? labelWidth10 : (text: string) => (labelWidth10(text) * tick) / 10);
/** Everything below was drawn for 10 px labels; at `tick` px each distance grows by this share. */
const grow = (tick: number): number => tick / 10;

/** Label options, as the draw carries them (absent = none). */
export interface CategoryAxisStyle {
  rotation?: number;
  wrap?: boolean;
  /** Review finding 4: the nest column's display name when the axis IS
   *  structurally nested (`StatDrawData.nestLabel`), null/absent otherwise
   *  — never inferred from the label text itself. */
  nestLabel?: string | null;
  /** Origin's merged label cells, one per slot (`Dist2Extra.tickLabels`): equal neighbours are one centred cell in the outer tier and
   *  the slot labels are blank. Absent or of another length = the labels as given. */
  cells?: readonly string[] | null;
  /** "auto": apply the wrap-or-rotate rule (module header) when neither
   *  `rotation` nor `wrap` is set. Absent = the options as given. */
  fit?: "auto";
  /** Draw the outer tier as group brackets (`statTierBrackets`), not separators. */
  brackets?: boolean;
  /** The group table under the labels (`lib/axisTable`, drawn by `statAxisTable`). */
  table?: AxisTable | null;
}

const LINE = 11; // px per 10px label line (at `tick` px: LINE * grow(tick))
const TOP = 6; // tick-label offset below the plot rect
const TIER = 14; // the outer tier's row
const CAPTION = 13; // gap from the labels to the axis caption

/** Fewest characters a label is cut to when fitting a rotated axis under
 *  the canvas cap; below this the rotation is dropped instead. */
const MIN_FIT_CHARS = 4;

function truncateLabel(s: string, max: number): string {
  const cps = Array.from(s);
  return cps.length > max ? `${cps.slice(0, max - 1).join("")}…` : s;
}

export interface CategoryAxisLayout {
  /** Lines drawn at each tick (inner labels when tiered). */
  lines: string[][];
  tiers: TierRun[] | null;
  /** Group brackets: each outer level's name as lines that fit under its bracket (one array per run); null otherwise. */
  outerLines: string[][] | null;
  /** The names under the brackets read upward (`bracketNames`: one of them could not be wrapped under its bracket). */
  outerTurned: boolean;
  /** The group table, how many of its columns are drawn (every `tableStep`-th) and where its first row starts, px below the plot's bottom edge. */
  table: AxisTable | null;
  tableStep: number;
  tableTop: number;
  /** The tiers are Origin's merged cells (`style.cells`): a cell's text is cut to its run's width, never over a neighbour's. */
  fitCells: boolean;
  /** How far below the rect the tick labels reach, px. */
  depth: number;
  /** Caption baseline offset below the rect, px. */
  captionY: number;
  /** The bottom margin the plot rect needs, px. */
  bottom: number;
  /** Review finding 7: the rotation ACTUALLY used — `style.rotation` unless
   *  capping (`maxBottom`) dropped it to fit, or `fit: "auto"` chose one.
   *  The painter reads THIS, never `style.rotation` directly, so a degraded
   *  layout's `depth`/`captionY` and its own rotated-text drawing can never
   *  disagree about which rotation the numbers above describe. */
  rotation: number;
  /** Whether the labels are wrapped — `style.wrap`, or `fit: "auto"`'s choice. */
  wrap: boolean;
  /** The share of the tick font the labels are drawn at (`fit: "auto"` made them smaller rather than turn or cut them); 1 = full size. */
  scale: number;
  /** Draw every `step`-th label only (1 = all): turned or wrapped labels in slots too narrow for them
   *  (`lib/categoryLabelStep`); the caption then says so. Upright unwrapped labels are never thinned. */
  step: number;
}

/** The slot width `fit: "auto"` broke the names to (`wrapToWidth`, at the pitch over the scale): lines come from it, not from the
 *  12-character rule of the explicit wrap switch. */
interface SlotWrap {
  width: number;
  scale: number;
}

/** One geometry attempt at (`wrap`, `maxLines`, `rotation`) — the pure inner
 *  half of `categoryAxisLayout`'s degrade ladder below. `fit` (cap only)
 *  cuts an unwrapped label to that many characters; absent, it is whole. */
function buildLayout(
  texts: readonly string[],
  wrap: boolean,
  maxLines: number,
  rot: number,
  tierPx: number,
  fit: number | undefined,
  slot: SlotWrap | undefined,
  tick: number,
): Omit<CategoryAxisLayout, "tiers" | "step" | "fitCells" | "outerLines" | "outerTurned" | "table" | "tableStep" | "tableTop"> {
  const labelWidth = widthAt(tick), g = grow(tick), lineBase = Math.round(LINE * g);
  const one = (t: string) => [fit === undefined ? t : truncateLabel(t, fit)];
  const scale = wrap && slot ? slot.scale : 1;
  const wrapped = (t: string) => (slot ? wrapToWidth(t, labelWidth, slot.width, maxLines) : null) ?? wrapLabel(t, LABEL_WRAP_WIDTH, maxLines);
  const lines = texts.map((t) => (wrap ? wrapped(t) : one(t)));
  const nLines = Math.max(1, ...lines.map((l) => l.length));
  // Measured, not counted: the widest line's own text width.
  const longest = rot === 0 ? 0 : Math.max(0, ...lines.flat().map(labelWidth)) * scale;
  const theta = (Math.abs(rot) * Math.PI) / 180;
  const line = lineBase * scale;
  const depth =
    rot === 0 ? nLines * line : Math.ceil(longest * Math.sin(theta) + nLines * line * Math.cos(theta));
  const captionY = TOP + depth + tierPx + Math.round(CAPTION * g);
  const title = tick === 10 ? LEGACY_TEXT.title : tick + 3;
  return { lines, depth, captionY, bottom: Math.max(48, captionY + title + 7), rotation: rot, wrap, scale };
}

/** The longest single line (in characters) a label rotated by `rot` can
 *  keep and still fit under `maxBottom` — null when upright (depth does not
 *  grow with length) or when fewer than `MIN_FIT_CHARS` would fit. */
function fitChars(maxBottom: number, rot: number, tierPx: number, tick: number): number | null {
  if (rot === 0) return null;
  const theta = (Math.abs(rot) * Math.PI) / 180;
  // `buildLayout`'s bottom, solved for `longest` (less 1 px for its ceil).
  const g = grow(tick);
  const room = maxBottom - (tick === 10 ? 11 : tick + 3) - 7 - Math.round(CAPTION * g) - tierPx - TOP - 1 - Math.round(LINE * g) * Math.cos(theta);
  const chars = Math.floor(room / (labelCharWidth(tick) * Math.sin(theta)));
  return chars >= MIN_FIT_CHARS ? chars : null;
}

/** The layout, with a crowded outer tier wrapped into its runs only where that costs the inner labels nothing: the wrapped lines
 *  take height from the canvas cap, and a cap that then forces the labels above upright (or thins them) is worse than the outer
 *  names running whole, as they always did. */
function computeCategoryAxisLayout(
  labels: readonly string[], style: CategoryAxisStyle, maxBottom: number | undefined, pitch: number | undefined, tick: number,
): CategoryAxisLayout {
  const wrapped = layoutOnce(labels, style, maxBottom, pitch, tick, true);
  if (!wrapped.outerLines || style.brackets) return wrapped;
  const plain = layoutOnce(labels, style, maxBottom, pitch, tick, false);
  const inner = (l: CategoryAxisLayout) => JSON.stringify([l.lines, l.rotation, l.wrap, l.scale, l.step]);
  return inner(wrapped) === inner(plain) ? wrapped : plain;
}

function layoutOnce(
  labels: readonly string[], style: CategoryAxisStyle, maxBottom: number | undefined, pitch: number | undefined, tick: number, wrapOuter: boolean,
): CategoryAxisLayout {
  const labelWidth = widthAt(tick), LINE_PX = Math.round(LINE * grow(tick));
  const plain = style.cells?.length === labels.length ? cellTiers(style.cells) : nestedTiers(labels, style.nestLabel);
  // Group brackets: the repeated "column = " of both tiers goes (the axis title names the columns), and a label keeps one character of air to its neighbour.
  const pairs = style.brackets && plain && !style.cells ? bracketPairs(plain.pairs) : null;
  const tiered = pairs && plain ? { inner: pairs.map((p) => p[1]), runs: plain.runs.map((r) => ({ ...r, label: pairs[r.first][0] })) } : plain;
  const texts = tiered ? tiered.inner : labels;
  const air = pairs ? labelCharWidth(tick) : 0;
  // Group brackets: a name wider than its bracket wraps (or is cut), and its extra lines get their own room under the tier.
  // Plain separators: a name wider than its run (a narrow stage, two windows side by side) used to run into its neighbours and off the
  // plot's edge, so only then it is wrapped (or turned) to its run too. Every name that fits keeps the whole, one-line look it always had.
  const crowded = wrapOuter && !style.brackets && !!tiered && !style.cells && pitch !== undefined
    && tiered.runs.some((r) => labelWidth(r.label) > (r.last - r.first + 1) * pitch - labelCharWidth(tick));
  const bracketed = style.brackets && tiered
    ? bracketNames(tiered.runs.map((r) => r.label), tiered.runs.map((r) => bracketNameWidth(r.last - r.first + 1, pitch ?? Infinity)), labelWidth, LINE_PX)
    : null;
  // Wrapped only when EVERY name then stands whole in its run: a name that cannot be (one word wider than its run) is still drawn whole
  // and unbroken like the export's, never cut to an ellipsis or turned on screen alone.
  const wrapped = crowded && tiered
    ? bracketNames(tiered.runs.map((r) => r.label), tiered.runs.map((r) => (r.last - r.first + 1) * (pitch ?? Infinity) - labelCharWidth(tick)), labelWidth, LINE_PX)
    : null;
  const names = bracketed ?? (wrapped && !wrapped.turned && wrapped.lines.every((l) => l.every(Boolean)) ? wrapped : null);
  const outerLines = names?.lines ?? null;
  const outerTurned = names?.turned ?? false;
  const tierRoom = !outerLines ? 0 : outerTurned ? Math.max(0, Math.max(...outerLines.flat().map(labelWidth)) - LINE_PX) : (Math.max(1, ...outerLines.map((l) => l.length)) - 1) * LINE_PX;
  const tierOnly = tiered ? Math.round(TIER * grow(tick)) + tierRoom + (outerLines && style.brackets ? BRACKET_TIP : 0) : 0; // brackets: the tips stand clear of the labels above
  // The group table takes its rows under the labels and the second tier (when the slots are measured: the layout without a pitch has none).
  const table = style.table && pitch !== undefined ? style.table : null;
  const tierPx = tierOnly + (table ? table.rows.length * LINE_PX + 4 : 0);
  const tStep = table && pitch !== undefined ? tableStep(widestCell(table), labelCharWidth(tick), pitch) : 1;
  // The long-label rule, over THIS canvas's slot pitch and text widths.
  const fit = style.fit === "auto" && pitch !== undefined
    ? fitCategoryLabels(texts, style.rotation ?? 0, style.wrap ?? false, labelWidth, pitch - air, LINE_PX)
    : { rotation: style.rotation ?? 0, wrap: style.wrap ?? false, scale: 1 };
  const wrap = fit.wrap;
  const rot = fit.rotation;
  const scale = "scale" in fit ? fit.scale : 1;
  // broken to the slot's own width only where `fit: "auto"` chose to wrap (an explicit `wrap` keeps its 12 characters)
  const slot: SlotWrap | undefined = wrap && !style.wrap && pitch !== undefined ? { width: (pitch - air) / scale, scale } : undefined;
  let built = buildLayout(texts, wrap, MAX_WRAP_LINES, rot, tierPx, undefined, slot, tick);
  if (maxBottom != null && built.bottom > maxBottom) {
    // Shorter wraps first, then ONE line cut to the characters the cap
    // leaves room for at this rotation, then no rotation (an unwrapped
    // upright label is one line deep however long it is).
    type Attempt = [boolean, number, number, number | undefined];
    const fit = fitChars(maxBottom, rot, tierPx, tick);
    const attempts: Attempt[] = wrap ? [[true, 2, rot, undefined], [true, 1, rot, undefined]] : [];
    if (fit !== null) attempts.push([false, 1, rot, fit]);
    attempts.push([false, 1, 0, undefined]);
    for (const [w2, ml, r2, f2] of attempts) {
      built = buildLayout(texts, w2, ml, r2, tierPx, f2, slot, tick);
      if (built.bottom <= maxBottom) break;
    }
    // Still over (an extreme canvas): clamp outright so the painter and the
    // hit-test/`plotRect` cap agree on ONE number even though the text
    // itself may then sit tight against the canvas edge.
    if (built.bottom > maxBottom) {
      const bottom = Math.max(48, maxBottom);
      const shrink = bottom - built.bottom;
      built = {
        ...built, bottom, depth: Math.max(0, built.depth + shrink), captionY: Math.max(0, built.captionY + shrink),
      };
    }
  }
  // Slots narrower than a turned (or wrapped) label needs: thin them rather than overlap (see `step`).
  // The cap left no room to turn the labels: upright, each is cut to its own slot (an ellipsis) rather than run into its neighbour.
  if (rot !== 0 && built.rotation === 0 && !built.wrap && maxBottom != null && pitch !== undefined) {
    // a slot too narrow for MIN_FIT_CHARS letters shares the room of the next one (every `s`-th label, `step` below)
    const cw = labelCharWidth(tick), s = Math.max(1, Math.ceil((MIN_FIT_CHARS * cw + air) / pitch));
    built = buildLayout(texts, false, 1, 0, tierPx, Math.floor((s * pitch - air) / cw), slot, tick);
  }
  // Labels the canvas cap forced upright (the rotation the fit chose did not fit) overlap in narrow slots just the same.
  const turned = built.rotation !== 0 || built.wrap || (rot !== 0 && maxBottom != null);
  const widest = Math.max(0, ...built.lines.flat().map(labelWidth)) * built.scale;
  const step = turned && pitch !== undefined ? categoryLabelStep(built.rotation, widest, pitch, LINE_PX) : 1;
  return { ...built, tiers: tiered?.runs ?? null, outerLines, outerTurned, table, tableStep: tStep, tableTop: built.depth + tierOnly + 4, fitCells: style.cells?.length === labels.length, step };
}

// Review finding 10: a size-1 memo keyed on the layout's own inputs. Every
// click/hover hit-test (`statRenderSelection.ts`, via `statRender.plotRect`)
// asks for the SAME draw's layout over and over between renders — without
// this, each one re-wrapped/re-measured every label from scratch. A real
// render always passes the CURRENT draw's inputs first (paint happens before
// any click can), so the common case (repeated clicks, no re-render between
// them) is a single string-key compare, not a re-layout; a genuinely new
// draw/size still invalidates and recomputes exactly once, byte-identical.
let lastLayoutKey: string | null = null;
let lastLayoutResult: CategoryAxisLayout | null = null;

/** The whole axis's geometry for these labels and options — pure (memoized
 *  by its own inputs; see the module note above). `pitch` is one slot's
 *  width, px (the plot rect's width over the slot count): what `fit:
 *  "auto"` measures the labels against; absent, the options apply as given.
 *
 *  Review finding 7: `maxBottom` (the plot rect's own cap, `h * 0.45`) is
 *  optional so every EXISTING caller (canvas paint, hit-test, and every
 *  test that predates the cap) keeps its byte-identical layout; `plotRect`
 *  passes it, which makes ITS capped margin and THIS layout's `depth` /
 *  `captionY` / `bottom` the SAME numbers by construction — no second
 *  `Math.min` anywhere else can drift from it. When the natural layout
 *  would not fit, wrapping is shortened, then a rotated label is cut to the
 *  characters that fit (the only place the screen shows less text than the
 *  export), then rotation dropped (in that order — rotation is usually the
 *  larger depth driver) before finally
 *  clamping outright, so a pathologically short canvas still gets a
 *  consistent (if tight) number rather than an uncapped one nothing else
 *  agrees with. */
export function categoryAxisLayout(
  labels: readonly string[], style: CategoryAxisStyle = {}, maxBottom?: number, pitch?: number, tick = 10,
): CategoryAxisLayout {
  // The measured widths are inputs too: a font that finishes loading
  // between two paints changes the depth, and must change the key.
  const key = JSON.stringify([
    labels, style.rotation, style.wrap, style.nestLabel, style.cells, style.fit, style.brackets, style.table?.rows.length, style.table ? widestCell(style.table) : 0, maxBottom, pitch, tick, labels.map(labelWidth10),
  ]);
  if (key === lastLayoutKey && lastLayoutResult) return lastLayoutResult;
  const result = computeCategoryAxisLayout(labels, style, maxBottom, pitch, tick);
  lastLayoutKey = key;
  lastLayoutResult = result;
  return result;
}

/** One slot's pitch in `rect`, px — the ONE number `plotRect`, the painter
 *  and the hit-test all hand the layout (they share the rect's width). */
export function slotPitch(rect: Pick<Rect, "w">, count: number): number {
  return rect.w / Math.max(1, count);
}

export function drawCategoryAxis(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  slots: { cx: number }[],
  labels: string[],
  caption: string,
  ink: string,
  muted: string,
  style: CategoryAxisStyle = {},
) {
  // Review finding 7: `rect.maxBottom` (set by `plotRect`) — the SAME cap,
  // so a degraded layout here is the IDENTICAL one the rect's own margin
  // was sized from, never an uncapped one that overruns the canvas.
  const t = rect.t ?? LEGACY_TEXT;
  const layout = categoryAxisLayout(labels, style, rect.maxBottom, slotPitch(rect, labels.length), t.tick);
  const base = rect.y + rect.h + TOP;
  const rot = layout.rotation; // NOT style.rotation -- capping may have dropped it, or auto-fit chose it
  const lineH = Math.round(LINE * grow(t.tick)) * layout.scale;
  ctx.font = figureFont(t.tick * layout.scale);
  ctx.fillStyle = muted;
  slots.forEach((s, i) => {
    if (!showsLabel(i, layout.step)) return;
    const sx = rect.x + s.cx * rect.w;
    const lines = layout.lines[i] ?? [""];
    const lw = Math.max(0, ...lines.map((l) => textWidth(ctx, l)));
    const [bw, bh] = [lw * Math.abs(Math.cos((rot * Math.PI) / 180)) + lineH * lines.length * Math.abs(Math.sin((rot * Math.PI) / 180)), lw * Math.abs(Math.sin((rot * Math.PI) / 180)) + lineH * lines.length * Math.abs(Math.cos((rot * Math.PI) / 180))];
    noteDrawnText(ctx, { kind: "tick", index: i, text: labels[i] ?? lines.join(" "), box: { left: rot === 0 ? sx - bw / 2 : rot > 0 ? sx - bw : sx, top: base, width: bw, height: bh } }); // the label's box, for typing it in place
    if (rot === 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      lines.forEach((line, li) => ctx.fillText(line, sx, base + li * lineH));
      return;
    }
    // Rotated: the label's END sits on the tick (matplotlib ha="right"); turned the other way (a negative angle) its START does.
    ctx.save();
    ctx.translate(sx, base);
    ctx.rotate((-rot * Math.PI) / 180);
    ctx.textAlign = rot > 0 ? "right" : "left";
    ctx.textBaseline = "middle";
    lines.forEach((line, li) => ctx.fillText(line, 0, (li - (lines.length - 1) / 2) * lineH));
    ctx.restore();
  });
  if (layout.tiers) drawOuterTier(ctx, rect, slots, layout, muted, t.tick, style.brackets === true);
  ctx.fillStyle = ink;
  let tableNote: string | null = null;
  if (layout.table) {
    ctx.font = figureFont(t.tick);
    const drawn = drawAxisTable(ctx, rect, slots, { table: layout.table, step: layout.tableStep, lineH: Math.round(LINE * grow(t.tick)), top: TOP + layout.tableTop }, ink, muted);
    tableNote = drawn ? tableHint(layout.tableStep) : "table: no room";
  }
  const typed = axisSide("x"); // the page's own title for this axis, if it typed one
  ctx.font = figureFont(t.title, typed?.titleStyle);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const cx = rect.x + rect.w / 2;
  const shown = fitNotedCaption(ctx, axisCaption(typed, caption), layout.step, tableNote ?? "", cx, canvasCssWidth(ctx));
  ctx.fillText(shown, cx, rect.y + rect.h + layout.captionY);
  const cw = textWidth(ctx, shown);
  noteDrawnText(ctx, { kind: "x", text: axisCaption(typed, caption), box: { left: cx - cw / 2, top: rect.y + rect.h + layout.captionY, width: cw, height: t.title } });
}

/** `text` cut with an ellipsis until it is no wider than `max` px (one character at least): a merged cell stays in its run. */
export function fitCell(text: string, max: number, tick = 10): string {
  const labelWidth = widthAt(tick);
  const cps = Array.from(text);
  if (labelWidth(text) <= max || cps.length <= 1) return text;
  let n = cps.length;
  while (n > 1 && labelWidth(`${cps.slice(0, n).join("")}…`) > max) n--;
  return `${cps.slice(0, n).join("")}…`;
}

/** The nested axis's second tier: each outer level once, centred under its
 *  run, and a separator from the axis line down to the tier between runs.
 *  The outer label is drawn WHOLE, as the export's outer tier is
 *  (`calc.figure_category_axis.style_category_axis`: one unwrapped,
 *  unrotated minor tick label per run) — it used to be cut to its run's
 *  width on screen only, so a one-box run of "lot = Anneal 450 C" read
 *  "lot …" on screen and in full in the figure. */
function drawOuterTier(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  slots: { cx: number }[],
  layout: CategoryAxisLayout,
  muted: string,
  tick: number,
  brackets = false,
) {
  const runs = layout.tiers ?? [];
  const x = (i: number) => rect.x + (slots[i]?.cx ?? 0) * rect.w;
  const bottom = rect.y + rect.h;
  const tierY = bottom + TOP + layout.depth + 2;
  const pitch = slots.length > 1 ? Math.abs(x(1) - x(0)) : rect.w;
  if (brackets) drawTierBrackets(ctx, slots.map((_, i) => x(i)), runs, pitch, tierY + BRACKET_TIP, muted);
  else {
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    runs.slice(0, -1).forEach((r) => {
      const sep = (x(r.last) + x(r.last + 1)) / 2;
      ctx.moveTo(sep, bottom);
      ctx.lineTo(sep, tierY + Math.round(LINE * grow(tick)));
    });
    ctx.stroke();
  }
  ctx.fillStyle = muted;
  ctx.font = figureFont(tick); // the labels above may be drawn smaller
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const lineH = Math.round(LINE * grow(tick));
  runs.forEach((r, i) => {
    const cx = (x(r.first) + x(r.last)) / 2;
    const named = layout.outerLines?.[i];
    const drop = brackets ? BRACKET_TIP + BRACKET_GAP : 2; // under the bracket's tip, or just under the tier's separators
    if (named && layout.outerTurned) {
      ctx.save(); // read upward, the end of the name just under its bracket
      ctx.translate(cx, tierY + drop);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(named[0], 0, 0);
      ctx.restore();
    } else if (named) named.forEach((line, li) => ctx.fillText(line, cx, tierY + (brackets ? drop : 0) + li * lineH));
    else ctx.fillText(layout.fitCells ? fitCell(r.label, (r.last - r.first + 1) * pitch, tick) : r.label, cx, tierY);
  });
}
