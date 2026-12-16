// The screen's half of F-1215: an imported arrow or line whose end lay on a note's ORIGINAL (Origin-size) box follows the note's fixed-size box
// (`lib/originNoteAttach.ts`, the shared rule). The shapes are copied once; a plugin registered BEFORE the shapes' own rewrites the copies' ends at
// every draw, from the plot's current scales (the note's box is in px and follows the plot's size). Lazy only: the shapes chunk reads it.
import type uPlot from "uplot";

import { annotationBox, annotationLayout, bandScaleOf } from "./annotationGeometry";
import { fontPx } from "./annotationFont";
import { readNoteLook } from "./objectLookRead";
import { attachEnd, scaledBox, TOL_EM, type Box, type Pt } from "./originNoteAttach";
import { noteRatio } from "./originTextSize";
import type { Annotation, Shape } from "./types";

const plain = (s: Shape): boolean => s.originWidth != null && (s.kind === "arrow" || s.kind === "line") && !s.pts && s.anchor !== "page";

/** Copies of `shapes` and the plugin that keeps the imported arrows on their notes, or null when nothing can be attached. */
export function attachedShapes(shapes: readonly Shape[], notes: readonly Annotation[] | undefined, font: string): { shapes: Shape[]; plugin: uPlot.Plugin } | null {
  const imported = (notes ?? []).filter((n) => n.corner && n.text && n.id.startsWith("figann-") && !n.size && noteRatio(readNoteLook(n.look)) !== undefined && readNoteLook(n.look)?.fw);
  if (!imported.length || !shapes.some(plain)) return null;
  const copies = shapes.map((s) => ({ ...s }));
  const plugin: uPlot.Plugin = {
    hooks: {
      draw: (u) => {
        const boxes: { old: Box; box: Box; tol: number }[] = [];
        for (const n of imported) {
          const l = annotationLayout(u, { ...n, id: "attach" }, font); // an id that is not an import's: the raw box, not the one moved into the frame
          const look = readNoteLook(n.look)!;
          if (!l?.rows || !l.size) continue;
          const oldPx = Math.max(fontPx(font) * (bandScaleOf(n) ?? 1), (look.pt! * u.bbox.width) / look.fw!); // the size the page's proportion gave it
          const k = oldPx / l.size;
          if (!(k > 1.02)) continue;
          const b = annotationBox(l);
          const box: Box = [b.left, b.top, b.width, b.height];
          const anchor: Pt = [u.valToPos(n.x, "x", true), u.valToPos(n.y, n.axis === 1 && u.scales.y2 ? "y2" : "y", true)];
          boxes.push({ old: scaledBox(box, anchor, k), box, tol: TOL_EM * oldPx });
        }
        shapes.forEach((s, i) => {
          const c = copies[i]!;
          [c.x1, c.y1, c.x2, c.y2] = [s.x1, s.y1, s.x2, s.y2];
          if (!plain(s) || !boxes.length) return;
          const pts: Pt[] = [[u.valToPos(s.x1, "x", true), u.valToPos(s.y1, "y", true)], [u.valToPos(s.x2, "x", true), u.valToPos(s.y2, "y", true)]];
          [0, 1].forEach((e) => {
            const hits = boxes.flatMap((b) => { const p = attachEnd(pts[e]!, pts[1 - e]!, b.old, b.box, b.tol); return p ? [{ area: b.old[2] * b.old[3], p }] : []; });
            if (!hits.length) return;
            const p = hits.reduce((a, h) => (h.area < a.area ? h : a)).p;
            const [vx, vy] = [u.posToVal(p[0], "x", true), u.posToVal(p[1], "y", true)];
            if (e === 0) [c.x1, c.y1] = [vx, vy];
            else [c.x2, c.y2] = [vx, vy];
          });
        });
      },
    },
  };
  return { shapes: copies, plugin };
}
