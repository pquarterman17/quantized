// The canvas's y-domain and the comparison marks as the export request carries
// them. Split out of `statStageExport.ts` (on the 500-line ceiling).

import type { ConnectWire, CurveWire } from "../../lib/boxConnect";
import type { BoxLookWire } from "../../lib/boxLook";
import { mergeLim } from "../../lib/statAxisView";
import type { ComparisonMarks } from "../../lib/statComparisons";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { barDomain, boxValueDomain, comparisonExtent, drawMarks, stripValueDomain } from "./statDrawMarks";
import { isPlainDraw } from "./statDrawKinds";
import { positionsWire } from "../../lib/statGroupPositions";
import type { StripLookWire, ViolinLookWire } from "../../lib/statModeLookWire";
import { bandwidthFactor } from "../../lib/statModeLook";
import { stripLooksOf } from "./statStripLook";
import { violinLooksOf } from "./statViolinLookPaint";
import { boxLooksOf } from "./statBoxLookPaint";
import { boxConnectOf, boxCurvesOf } from "./statBoxConnectPaint";
import { pageMarksWire } from "./statPageMarks";
import { onAxis } from "./statOnAxis";
import { rightAxisWire } from "./statRightSpace";
import type { StatDrawData } from "./statRender";

/** Review finding 2: the canvas's box/strip value domain (`statDrawMarks.
 *  boxValueDomain`/`stripValueDomain`) always spans every raw datum
 *  (fliers, hidden points) so toggling a mark never rescales the plot --
 *  but matplotlib autoscales to whatever it actually drew, which is a
 *  NARROWER range whenever a mark is hidden (`points: "none"`, say). Rather
 *  than change either side's domain rule, send the canvas's own range as an
 *  explicit y-limit so the export matches it exactly (`ax.set_ylim`, see
 *  `figure_statplots.render_statplot_figure`'s `y_domain`). Violin has no
 *  such divergence (its domain is the KDE curve's own extent, never the
 *  points') so this is box/strip only. */
export function canvasYDomain(draw: StatDrawData | null, m: ResolvedStatMarks | null): [number, number] | null {
  const auto = autoYDomain(draw, m);
  // The page's typed range (`StatDrawData.axes`) laid over the painter's own domain, as the canvas draws it.
  return auto && draw?.axes?.y.lim ? mergeLim(auto, draw.axes.y.lim) : auto;
}

function autoYDomain(draw: StatDrawData | null, m: ResolvedStatMarks | null): [number, number] | null {
  if (!draw) return null;
  // An Origin page's fixed Y range (`withValueRange`) is the window the canvas draws, so the export takes it too (violin included).
  if ((draw.mode === "box" || draw.mode === "violin") && draw.view?.y) return draw.view.y;
  if (draw.mode === "box") return boxValueDomain(draw.boxes, m ?? drawMarks(draw), comparisonExtent(draw));
  if (draw.mode === "strip") return stripValueDomain(draw);
  return null;
}

/** `{ comparisons }` (and the page marks, `pageMarksWire`) for the request when `draw` carries brackets or letters
 *  (the laid-out geometry itself, posted verbatim: screen and figure share
 *  ONE layout), else nothing. */
export interface BoxLayoutWire {
  box_layout?: {
    looks: (BoxLookWire | null)[]; span?: number; curves?: (CurveWire | null)[]; connect?: ConnectWire;
    /** The violins' and strip groups' looks, one per plotted group (null = none), and the violin's kernel bandwidth. */
    violins?: (ViolinLookWire | null)[]; strips?: (StripLookWire | null)[]; bandwidth?: string | number;
    /** F-967: the groups drawn against a right-hand Y (one flag per exported group), its span, step and title. */
    right?: { on: boolean[]; lim: [number, number]; title: string; step?: number };
  };
}

/** The violin's or strip's part of `box_layout` (S30-S32, S35): their looks and the violin's bandwidth. Nothing when none is set. */
function modeLayoutWire(draw: Extract<StatDrawData, { mode: "violin" | "strip" }>): BoxLayoutWire {
  const m = drawMarks(draw);
  if (draw.mode === "violin") {
    const violins = violinLooksOf(draw, m);
    const bw = m.modeLooks?.["*"]?.bandwidth;
    return violins || bw ? { box_layout: { looks: [], ...(violins ? { violins } : {}), ...(bw ? { bandwidth: bandwidthFactor(bw) ?? bw } : {}) } } : {};
  }
  const strips = draw.mode === "strip" ? stripLooksOf(draw, m) : undefined;
  return strips ? { box_layout: { looks: [], strips } } : {};
}

/** Plan item 53: the box looks (one wire object per plotted box) and the axis span a gap between groups made, when the draw has either;
 *  F-967: and the groups on a right-hand Y axis. */
export function boxLayoutWire(draw: StatDrawData | null): BoxLayoutWire {
  const base = looksLayoutWire(draw);
  const slots = draw && "slots" in draw ? draw.slots : null;
  const right = rightAxisWire(draw, (per, empty) => onAxis(slots, per, empty)?.values ?? [...per]);
  return right ? { box_layout: { looks: [], ...base.box_layout, right } } : base;
}

function looksLayoutWire(draw: StatDrawData | null): BoxLayoutWire {
  if (draw && (draw.mode === "violin" || draw.mode === "strip")) return modeLayoutWire(draw);
  if (!draw || draw.mode !== "box") return {};
  const m = drawMarks(draw);
  const looks = boxLooksOf(draw, m);
  const curves = boxCurvesOf(draw, m);
  const connect = boxConnectOf(draw, m);
  const first = draw.slots?.[0];
  const span = first?.span !== undefined && draw.slots?.every((s) => typeof s.x === "number") ? first.span : undefined;
  if (!looks && !curves && !connect && span === undefined) return {};
  return { box_layout: { looks: looks ?? [], ...(span !== undefined ? { span } : {}), ...(curves ? { curves } : {}), ...(connect ? { connect } : {}) } };
}

export function comparisonWire(draw: StatDrawData | null): { comparisons?: ComparisonMarks } & ReturnType<typeof pageMarksWire> & ReturnType<typeof positionsWire> & BoxLayoutWire {
  const c = draw && !isPlainDraw(draw) ? draw.comparisons : null;
  return { ...(c && (c.brackets.length || c.letters.length) ? { comparisons: c } : {}), ...pageMarksWire(draw, canvasYDomain(draw, null)), ...positionsWire(draw && "slots" in draw ? draw.slots : null), ...boxLayoutWire(draw) }; // + an Origin page's legend and stars
}

/** The bar chart's `y_domain` on the request: an Origin layer's fixed Y, or the canvas's own domain when a value is written on the bars (it holds the room
 *  they need; the figure would autoscale without it). Nothing otherwise: the figure autoscales as it always did. */
export function barYDomain(draw: Extract<StatDrawData, { mode: "bar" }>): { y_domain?: [number, number] } {
  if (draw.valueRange) return { y_domain: draw.valueRange };
  const m = drawMarks(draw);
  return Object.values(m.seriesLooks ?? {}).some((l) => l.barValue) ? { y_domain: barDomain(draw, m) } : {};
}
