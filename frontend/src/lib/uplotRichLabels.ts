// Rich-text axis-label + title plugin (GOTO #5). `buildOpts` is the single
// chokepoint: when an axis label / title parses as rich text it blanks the
// plain uPlot label (label: "" still RESERVES the labelSize band) and pushes
// this plugin, so every plot window that builds through uplotOpts —
// PlotStage, snapshot/pinned windows, MultiPanel facets, waterfall, refl,
// inset — renders rich labels with zero per-caller wiring.
//
// Canvas axis labels replicate uPlot 1.6.32's own label pass (uPlot.esm.js
// "axis label" block): position from the axis's internal `_lpos` (the inner
// edge of the reserved label band, CSS px) + labelGap, centered on the plot
// area; side 2 (bottom x) draws with a TOP baseline, sides 3/1 (left/right
// y) rotate ∓90° around the band line with a BOTTOM baseline. Our renderer
// draws on the ALPHABETIC baseline, so top/bottom convert via fixed
// ascent/descent fractions (≈0.78/0.22 em of the UI font) — within ~1 px of
// uPlot's plain draw at label sizes.
//
// The title is a DOM element (uPlot's `.u-title` div): the init hook swaps
// its text content for rich DOM nodes (<i>/<sub>/<sup>), keeping uPlot's own
// layout/height reservation untouched.

import type uPlot from "uplot";

import { claimCursor } from "./annotationHit";
import { axisLabelRect, hitAxisLabel, type LabelRect } from "./axisLabelHit";
import type { RichNode } from "./richtext";
import { ASCENT_EM, DESCENT_EM, drawRich, measureRich } from "./richtextCanvas";
import { textFontCss } from "./textFontCss";
import { runCss } from "./richSpansEdit";
import { lookOf } from "./titleLook";
import { drawTopTitle, drawTurned, enableTitleDrag, familyOf, fitTitleBands, rotOf, styleTitleEl, styleTopTitle, weightOf, withSpans } from "./uplotTitleLook";
import type { AxisKey, AxisLabelOffsets, AxisLabelStyle, AxisLabelStyles } from "./types";
import { ownerDoc } from "./ownDocument";
import { plotRatio } from "./plotRatio";
import type { RawPixelPlugin } from "./uplotPointer";

/** Drag-to-reposition the axis titles (Origin-parity, persisted in the view).
 *  `offsets` ALWAYS apply (a moved title stays moved in every tool); the drag
 *  interaction (and its onMove/onReset/onEdit commits) is only wired when
 *  `interactive` (the pointer tool). */
export interface AxisLabelEditOpts {
  offsets: AxisLabelOffsets;
  /** Per-axis title text style (size/italic/bold); ALWAYS applied. */
  styles: AxisLabelStyles;
  interactive: boolean;
  onMove: (axis: AxisKey, offset: [number, number]) => void;
  onReset: (axis: AxisKey) => void;
  /** Double-click on a title (without Alt): type it in place. `at` is where it is drawn, in client px. */
  onEdit?: (axis: AxisKey, at: { box: LabelRect; vertical: boolean; source: string | undefined }) => void;
  /** Each title's source text (`buildOpts`): what the box starts with, tags and `$...$` included. */
  sources?: Partial<Record<AxisKey, string>>;
  /** Right-click a title → open the Format menu at the pointer (client px). */
  onContextMenu: (axis: AxisKey, clientX: number, clientY: number) => void;
}

const AXIS_KEYS: readonly AxisKey[] = ["x", "y", "y2"];
const DRAG_THRESHOLD = 3; // px — a shorter move is a click, not a drag

export interface RichLabelAsts {
  x?: RichNode[] | null;
  y?: RichNode[] | null;
  y2?: RichNode[] | null;
  title?: RichNode[] | null;
}

export interface RichLabelStyle {
  /** Axis-title font size in CSS px (uplotOpts's `titlePx`). */
  px: number;
  /** UI font family (the `--font-ui` stack — labels are prose, not data). */
  family: string;
  /** Label ink — the same axis stroke colour uPlot's plain label uses. */
  color: string;
  weight?: string;
  /** The plot title's own font (`PlotView.titleFont`, via `textFontCss`), applied to uPlot's `.u-title` whether or not it is rich. */
  titleFont?: AxisLabelStyle;
}

/** AST -> DOM nodes for HTML surfaces owned imperatively (the uPlot title).
 *  React surfaces (legend, editor previews) use components/primitives/RichText
 *  instead; both renderers walk the same AST shape. */
export function richDomFragment(nodes: RichNode[], doc: Document): DocumentFragment {
  const frag = doc.createDocumentFragment();
  for (const n of nodes) {
    if (n.kind === "text") {
      if (n.st) {
        const s = doc.createElement("span");
        Object.assign(s.style, runCss(n.st));
        if (n.italic) s.style.fontStyle = "italic";
        if (n.bold) s.style.fontWeight = "700";
        s.textContent = n.text;
        frag.appendChild(s);
      } else if (n.italic || n.bold) {
        const i = doc.createElement(n.bold ? "b" : "i");
        i.textContent = n.text;
        frag.appendChild(i);
      } else {
        frag.appendChild(doc.createTextNode(n.text));
      }
    } else if (n.kind === "frac") {
      // Stacked column with a rule (MAIN #28); mirrors RichText.tsx's CSS.
      const col = doc.createElement("span");
      col.style.cssText =
        "display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;line-height:1.05;margin:0 0.15em";
      const num = doc.createElement("span");
      num.style.cssText = "border-bottom:1px solid currentColor;padding:0 0.15em";
      num.appendChild(richDomFragment(n.num, doc));
      const den = doc.createElement("span");
      den.style.cssText = "padding:0 0.15em";
      den.appendChild(richDomFragment(n.den, doc));
      col.append(num, den);
      frag.appendChild(col);
    } else if (n.kind === "sqrt") {
      const wrap = doc.createElement("span");
      wrap.style.whiteSpace = "nowrap";
      if (n.index) {
        const sup = doc.createElement("sup");
        sup.style.fontSize = "0.6em";
        sup.appendChild(richDomFragment(n.index, doc));
        wrap.appendChild(sup);
      }
      wrap.appendChild(doc.createTextNode("√"));
      const rad = doc.createElement("span");
      rad.style.cssText = "border-top:1px solid currentColor;padding:0 0.1em";
      rad.appendChild(richDomFragment(n.radicand, doc));
      wrap.appendChild(rad);
      frag.appendChild(wrap);
    } else if (n.kind === "bigop") {
      const glyph = doc.createElement("span");
      glyph.style.fontSize = "1.3em";
      glyph.textContent = n.op;
      if (!n.over && !n.under) {
        frag.appendChild(glyph);
      } else {
        const col = doc.createElement("span");
        col.style.cssText =
          "display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;line-height:1";
        if (n.over) {
          const o = doc.createElement("span");
          o.style.fontSize = "0.6em";
          o.appendChild(richDomFragment(n.over, doc));
          col.appendChild(o);
        }
        col.appendChild(glyph);
        if (n.under) {
          const u = doc.createElement("span");
          u.style.fontSize = "0.6em";
          u.appendChild(richDomFragment(n.under, doc));
          col.appendChild(u);
        }
        frag.appendChild(col);
      }
    } else {
      const el = doc.createElement(n.kind); // "sub" | "sup"
      el.style.fontSize = "0.7em"; // match the canvas SCRIPT_SCALE
      el.appendChild(richDomFragment(n.children, doc));
      frag.appendChild(el);
    }
  }
  return frag;
}

/** uPlot keeps the label band position on the axis object (internal). */
type AxisWithLpos = uPlot.Axis & { _lpos?: number };
/** The size in CSS px of a canvas font string ("600 9.8px system-ui"), or undefined. */
const fontPx = (font: unknown): number | undefined => {
  const m = /([\d.]+)px/.exec(String(font));
  return m ? Number(m[1]) : undefined;
};

export function richLabelsPlugin(
  asts: RichLabelAsts,
  style: RichLabelStyle,
  edit?: AxisLabelEditOpts,
  // Axes uPlot has BLANKED so the plugin must DRAW them (rich labels + any with
  // a drag offset). Others are drawn by uPlot at their default position; the
  // plugin only MEASURES them (for the drag hit-box) — this keeps plain,
  // unmoved titles on uPlot's own draw (zero rendering change).
  drawn?: Partial<Record<AxisKey, boolean>>,
): RawPixelPlugin {
  // Axis index convention fixed by buildOpts: 0 = x, 1 = y, 2 = y2.
  // A title with colour / size / font / underline spans swaps its AST (lib/richSpans.ts) while it is the same text as the plain one.
  const byAxis: (RichNode[] | null | undefined)[] = [asts.x, asts.y, asts.y2].map((a, i) => withSpans(a, edit?.styles?.[AXIS_KEYS[i]]));
  // CSS-px hit boxes for each drawn title, refreshed every draw (drag reads them).
  const rects: Partial<Record<AxisKey, LabelRect>> = {};
  // Live drag preview: overrides the committed offset for the dragged axis.
  let drag: { axis: AxisKey; live: [number, number] } | null = null;
  let topText: string | null = null; // the top X title when it has a colour or an angle of its own: drawn here, not by uPlot
  const offsetFor = (axis: AxisKey): [number, number] =>
    drag && drag.axis === axis ? drag.live : (edit?.offsets[axis] ?? [0, 0]);

  return {
    rawPixels: true, // a title stands on its axis' own canvas side, on a turned plot too
    // Before uPlot lays out: a hidden title gives its band back, a turned one widens it (lib/uplotTitleLook.ts).
    opts: (_u: uPlot, o: uPlot.Options): uPlot.Options => {
      fitTitleBands(o, byAxis, edit?.styles ?? {}, drawn ?? {}, { family: style.family, weight: style.weight ?? "400" }, style.px);
      topText = styleTopTitle(o, edit?.styles.top, style.family, style.px);
      return o;
    },
    hooks: {
      init: (u: uPlot): void => {
        const el = u.root.querySelector<HTMLElement>(".u-title");
        if (el && style.titleFont) Object.assign(el.style, textFontCss(style.titleFont));
        if (!el) return;
        // The title with colour / size / font / underline spans swaps in while the tagged source is exactly this text.
        const plain = asts.title ?? ((el.textContent ?? "").trim() ? [{ kind: "text" as const, text: (el.textContent ?? "").trim(), italic: false }] : null);
        const title = withSpans(plain, style.titleFont);
        if (!title || (!asts.title && title === plain)) return;
        el.textContent = "";
        el.appendChild(richDomFragment(title, el.ownerDocument));
      },
      draw: (u: uPlot): void => {
        const pxr = plotRatio(u);
        const { ctx } = u;
        const cssCenterX = (u.bbox.left + u.bbox.width / 2) / pxr;
        const cssCenterY = (u.bbox.top + u.bbox.height / 2) / pxr;
        const titleEl = style.titleFont?.look ? u.root.querySelector<HTMLElement>(".u-title") : null;
        if (titleEl) styleTitleEl(titleEl, style.titleFont, style.family, u.bbox.left / pxr, u.width - (u.bbox.left + u.bbox.width) / pxr, !!edit);
        byAxis.forEach((ast, i) => {
          const key = AXIS_KEYS[i];
          if (!ast || ast.length === 0) {
            delete rects[key];
            return;
          }
          const axis = u.axes[i] as AxisWithLpos | undefined;
          if (!axis || axis._lpos == null) {
            delete rects[key];
            return;
          }
          // Same defaults buildOpts produces: x bottom (2), y left (3), y2 right (1).
          // Widened to plain `number`: uPlot's `Axis.Side` is a `const enum`
          // (0 top/1 right/2 bottom/3 left) — mixed with the literal
          // fallbacks above, comparing it against bare 0/3 below is exactly
          // the enum-vs-non-enum-literal mix no-unsafe-enum-comparison
          // flags; the values are correct (there is no other side to
          // compare against), only the static enum identity is being erased.
          const side: number = axis.side ?? (i === 0 ? 2 : i === 1 ? 3 : 1);
          const shiftDir = side === 0 || side === 3 ? -1 : 1;
          const lposCss = axis._lpos + (axis.labelGap ?? 0) * shiftDir;
          const lpos = Math.round(lposCss * pxr);
          // Per-axis Format style (size/italic/bold) overrides the defaults.
          const st = edit?.styles?.[key];
          const look = lookOf(st);
          // the axis' own title size, which a panel of an imported page scales with its bands (the plot-wide `style.px` is not scaled)
          const labelCssPx = st?.size ?? fontPx(axis.labelFont) ?? style.px;
          const px = labelCssPx * pxr; // uPlot scales fonts to device px; so do we
          const ink = look.color ?? style.color;
          const font = {
            px,
            family: familyOf(look.family, style.family),
            weight: weightOf(st, style.weight ?? "400"),
            italic: st?.italic,
          };
          const vertical = side % 2 === 1;
          // The plugin DRAWS a title only when uPlot blanked it (rich / offset)
          // or it's being dragged; otherwise uPlot draws it at default and the
          // plugin only measures its width for the hit box.
          const isDrawn = !!drawn?.[key] || drag?.axis === key;
          const [dx, dy] = isDrawn ? offsetFor(key) : ([0, 0] as [number, number]);
          let cssW = 0;
          ctx.save();
          if (isDrawn && look.rot !== undefined) {
            // A title turned off its axis' own angle: drawn about the centre of the band it takes.
            const t = drawTurned(ctx, ast, font, ink, rotOf(key, st), side, lpos, [Math.round(u.bbox.left + u.bbox.width / 2), Math.round(u.bbox.top + u.bbox.height / 2)], [dx, dy], pxr);
            ctx.restore();
            rects[key] = axisLabelRect(t.cx, t.cy, t.w, t.h, false);
            return;
          }
          if (!isDrawn) {
            cssW = measureRich(ctx, ast, font) / pxr;
          } else if (vertical) {
            ctx.translate(lpos + dx * pxr, Math.round(u.bbox.top + u.bbox.height / 2) + dy * pxr);
            ctx.rotate((side === 3 ? -Math.PI : Math.PI) / 2);
            cssW = drawRich(ctx, ast, 0, -DESCENT_EM * px, font, ink, "center") / pxr;
          } else {
            const x = Math.round(u.bbox.left + u.bbox.width / 2) + dx * pxr;
            // side 2 (bottom): uPlot uses a TOP baseline at lpos; side 0: BOTTOM.
            const y = (side === 2 ? lpos + ASCENT_EM * px : lpos - DESCENT_EM * px) + dy * pxr;
            cssW = drawRich(ctx, ast, x, y, font, ink, "center") / pxr;
          }
          ctx.restore();
          // Record the CSS-px grab box centered on the (offset) title.
          const cx = vertical ? lposCss + dx : cssCenterX + dx;
          const cy = vertical ? cssCenterY + dy : lposCss + labelCssPx * 0.5 + dy;
          rects[key] = axisLabelRect(cx, cy, cssW, labelCssPx, vertical);
        });
        if (topText && edit?.styles.top) drawTopTitle(u, topText, edit.styles.top, style.family, style.px, pxr);
      },
      ready: edit?.interactive
        ? (u: uPlot): void => {
            const root = u.root;
            enableTitleDrag(root, () => style.titleFont);
            const at = (e: MouseEvent): { x: number; y: number } => {
              const r = root.getBoundingClientRect();
              return { x: e.clientX - r.left, y: e.clientY - r.top };
            };
            root.addEventListener("mousemove", (e: MouseEvent) => {
              if (drag) return; // cursor fixed while a drag owns the pointer
              const p = at(e);
              if (hitAxisLabel(rects, p.x, p.y)) {
                root.style.cursor = "move";
                claimCursor(e); // don't let a sibling plugin clobber it back
              }
            });
            root.addEventListener("dblclick", (e: MouseEvent) => {
              const axis = hitAxisLabel(rects, at(e).x, at(e).y);
              if (axis && edit.onEdit && !e.altKey) { // Alt+double-click falls through to the Axis popup
                e.preventDefault();
                e.stopImmediatePropagation();
                const r = rects[axis]!;
                const o = root.getBoundingClientRect();
                edit.onEdit(axis, { box: { left: o.left + r.left, top: o.top + r.top, width: r.width, height: r.height }, vertical: r.height > r.width, source: edit.sources?.[axis] });
              }
            });
            root.addEventListener("contextmenu", (e: MouseEvent) => {
              const axis = hitAxisLabel(rects, at(e).x, at(e).y);
              if (axis) {
                e.preventDefault();
                e.stopImmediatePropagation();
                edit.onContextMenu(axis, e.clientX, e.clientY);
              }
            });
            root.addEventListener("mousedown", (e: MouseEvent) => {
              if (e.button !== 0) return;
              const axis = hitAxisLabel(rects, at(e).x, at(e).y);
              if (!axis) return;
              e.preventDefault();
              // Same node hosts the annotation/shape mousedown listeners —
              // stopImmediatePropagation (not stopPropagation) so those siblings
              // don't ALSO start a gesture (see uplotOverlays' bug-hunt note).
              e.stopImmediatePropagation();
              const base = edit.offsets[axis] ?? ([0, 0] as [number, number]);
              drag = { axis, live: base };
              const onMove = (ev: MouseEvent): void => {
                drag = { axis, live: [base[0] + (ev.clientX - e.clientX), base[1] + (ev.clientY - e.clientY)] };
                u.redraw();
              };
              const onUp = (ev: MouseEvent): void => {
                ownerDoc(u.over).removeEventListener("mousemove", onMove);
                ownerDoc(u.over).removeEventListener("mouseup", onUp);
                const final = drag?.live ?? base;
                const moved = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) >= DRAG_THRESHOLD;
                drag = null;
                if (moved) edit.onMove(axis, final);
                u.redraw();
              };
              ownerDoc(u.over).addEventListener("mousemove", onMove);
              ownerDoc(u.over).addEventListener("mouseup", onUp);
            });
          }
        : undefined,
    },
  };
}
export { drawExtraTitleLines, planAxisTitles } from "./axisTitleFit"; // a long axis title wrapped, then smaller (lazy with the title drawing)
