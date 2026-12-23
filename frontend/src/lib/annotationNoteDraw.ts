// Drawing one note (an annotation's frame, text and selection) from its layout, split out of lib/uplotAnnotations.ts so
// that it takes a canvas context and a layout, never a uPlot instance: any plot that can say where a note's box is on its
// canvas (the statistics stage) draws a note with the same function. The look it applies (font family, bold, italic,
// rotation, frame width) is `Annotation.look`, edited by the note popup; `tests/fixtures/wire/note_look.json` pins the export
// to the same numbers.
import {
  annotationBox,
  annotationFont,
  annotationRichFont,
  DEFAULT_FRAME_PAD,
  resolveFrameFill,
  resolveFrameOpacity,
  resolveFrameStroke,
  type AnnotationLayout,
} from "./annotationGeometry";
import { strokeOverFace } from "./inkOverFill";
import { readNoteLook } from "./objectLookRead";
import { NOTE_HALO_PX } from "./noteFace";
import { haloContext, withoutBoxes } from "./noteFaceKeep";
import type { Box } from "./noteKeepInFrame";
import { notePivot } from "./noteRotate";
import { DESCENT_EM, drawRich } from "./richtextCanvas";
import type { Annotation } from "./types";
import { plotRatio } from "./plotRatio";

/** A frame width in points as canvas px (1 pt = 4/3 px); an absent width is the one-pixel line every frame had. */
export const noteBorderPx = (raw: Annotation["look"]): number => {
  const look = readNoteLook(raw);
  return look?.bw === undefined ? 1 : look.bw * (4 / 3);
};

/** Draw an annotation's `frame` (MAIN #27's "text box") — a filled+stroked rect BEHIND its text, padded around the SAME
 *  `annotationBox` the hit-test and selection outline use. A fill of "none" draws no fill, a width of 0 no line. */
export function drawNoteFrame(
  ctx: CanvasRenderingContext2D,
  box: { left: number; top: number; width: number; height: number },
  a: Pick<Annotation, "frame" | "look">,
  inkColor: string,
  paperColor: string,
  keep?: readonly Box[],
  unit = 1, // canvas px per CSS px: the padding and the line are CSS px
): void {
  const frame = a.frame;
  if (!frame) return;
  const pad = (frame.pad ?? DEFAULT_FRAME_PAD) * unit;
  const fill = resolveFrameFill(frame, paperColor);
  const line = noteBorderPx(a.look) * unit;
  const [x, y, w, h] = [box.left - pad, box.top - pad, Math.max(box.width, 1) + pad * 2, box.height + pad * 2];
  ctx.save();
  ctx.globalAlpha = resolveFrameOpacity(frame);
  ctx.strokeStyle = fill === "none" || /^#[0-9a-f]{6}00$/i.test(fill) ? resolveFrameStroke(frame, inkColor) : strokeOverFace(resolveFrameStroke(frame, inkColor), fill); // Origin's black frame stays visible on a dark face
  ctx.lineWidth = line;
  if (fill !== "none" && !/^#[0-9a-f]{6}00$/i.test(fill)) { // none or a clear colour: no background
    ctx.fillStyle = fill;
    withoutBoxes(ctx, keep, () => ctx.fillRect(x, y, w, h)); // a face leaves the ticks that cross it visible
  }
  if (line > 0) {
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

/** Run `fn` with the canvas turned the way the note is (counter-clockwise `layout.rot` degrees about the note's pivot). */
export function withNoteTurn(ctx: CanvasRenderingContext2D, layout: AnnotationLayout, corner: Annotation["corner"], fn: () => void, turn = true): void {
  if (!layout.rot || !turn) return fn();
  const p = layout.pivot ?? notePivot(corner, annotationBox(layout));
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate((-layout.rot * Math.PI) / 180);
  ctx.translate(-p.x, -p.y);
  fn();
  ctx.restore();
}

/** The frame and the text rows of one note, turned as its layout says. `ink` is the text colour, `paper` a frame's default fill. */
export function drawNoteBody(
  ctx: CanvasRenderingContext2D,
  a: Annotation,
  layout: AnnotationLayout,
  o: { font: string; ink: string; frameInk: string; paper: string; turn?: boolean; halo?: string; keep?: readonly Box[]; unit?: number },
): void {
  const look = readNoteLook(a.look);
  withNoteTurn(ctx, layout, a.corner, () => {
    if (a.text && a.frame) drawNoteFrame(ctx, annotationBox(layout), a, o.frameInk, o.paper, layout.rot ? undefined : o.keep, o.unit);
    if (!a.text) return;
    const turned = !!layout.rot && o.turn !== false;
    const { tx, ty, align } = layout;
    const left = annotationBox(layout).left;
    // A corner note draws one row per line from its top-left corner; every other annotation is one row.
    const rows = layout.rows ?? [{ text: a.text, rich: layout.rich, width: layout.textWidth }];
    rows.forEach((row, i) => {
      const lineY = ty + i * layout.lineHeight;
      if (row.rich) {
        // The SAME shared canvas renderer the axis-label plugin draws with; it draws on the alphabetic baseline, so the
        // bottom baseline `lineY` is converted as uplotRichLabels.ts does.
        const richFont = annotationRichFont(o.font, layout.size ?? a.size, look);
        const drawX = turned ? left : align === "right" ? tx - row.width : tx;
        ctx.save();
        if (o.halo) { // the halo of a crossed imported note, as a plain note has it
          ctx.save();
          withoutBoxes(ctx, o.keep, () => drawRich(haloContext(ctx, o.halo!, NOTE_HALO_PX * plotRatio()), row.rich!, drawX, lineY - DESCENT_EM * richFont.px, richFont, o.ink));
          ctx.restore();
        }
        drawRich(ctx, row.rich, drawX, lineY - DESCENT_EM * richFont.px, richFont, o.ink);
        ctx.restore();
      } else {
        ctx.font = annotationFont(o.font, layout.size ?? a.size, look);
        ctx.fillStyle = o.ink;
        ctx.textAlign = turned ? "left" : align;
        if (o.halo) { // a crossed imported note: a paper stroke round the glyphs (lib/noteFace.ts)
          ctx.save();
          ctx.strokeStyle = o.halo;
          ctx.lineWidth = NOTE_HALO_PX * plotRatio();
          ctx.lineJoin = "round";
          withoutBoxes(ctx, o.keep, () => ctx.strokeText(row.text, turned ? left : tx, lineY)); // never over a tick
          ctx.restore();
        }
        ctx.fillText(row.text, turned ? left : tx, lineY);
      }
    });
  }, o.turn !== false);
}
