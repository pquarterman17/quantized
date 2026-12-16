// The shapes plugins of one plot, assembled in the lazy shapes chunk (the eager `uplotOpts.buildOpts` makes one call): the plain shapes'
// plugin (`uplotShapes.ts`: arrow, line, rectangle, ellipse, the measures) and the many-point kinds' (`uplotPolyShapes.ts`). The
// many-point plugin is registered FIRST, so a press on one of its shapes is its own and the plain plugin never sees it. Wired when
// there is something to SHOW (shapes) or something to DO (an armed drawing tool, even with no shape yet).
import type uPlot from "uplot";

import { inkedShapes } from "./statNoteInk";
import { attachedShapes } from "./originShapeAttach";
import type { Annotation, Shape } from "./types";
import { polyShapesPlugin } from "./uplotPolyShapes";
import { shapesPlugin, type ShapeEditOpts } from "./uplotShapes";

export { shapesPlugin };

/** What the stage hands the plot: the shapes, the pointer-mode handlers and the drawing mode's. */
export interface ShapePluginArgs {
  shapes?: Shape[];
  edit?: Omit<ShapeEditOpts, "interactive" | "drawKind" | "onDrawCommit"> | null;
  draw?: Pick<ShapeEditOpts, "drawKind" | "onDrawCommit"> | null;
  /** The plot's notes: an imported arrow stays on its fixed-size note (`lib/originShapeAttach.ts`). */
  notes?: Annotation[];
}

export function shapePlugins(a: ShapePluginArgs, env: { ink: string; accent: string; pointer: boolean; font: string; dark?: boolean }): uPlot.Plugin[] {
  const kind = a.draw?.drawKind ?? null;
  const polyDraw = kind === "polyline" || kind === "polygon" || kind === "curve" || kind === "freehand";
  const inked = inkedShapes(a.shapes, !!env.dark, env.ink) ?? []; // imported black follows the ink on a dark plot (screen only)
  const att = attachedShapes(inked, a.notes, env.font);
  const shapes = att?.shapes ?? inked;
  const plain = shapes.filter((s) => !s.pts);
  const interactive = env.pointer && !!a.edit;
  const common = { interactive, selectColor: env.accent, selectedId: a.edit?.selectedId ?? null, onSelect: a.edit?.onSelect };
  const out: uPlot.Plugin[] = att ? [att.plugin] : []; // first: it moves the ends before any shapes plugin draws
  if (shapes.length > plain.length || polyDraw) {
    out.push(polyShapesPlugin(shapes, env.ink, {
      ...common, onReshape: a.edit?.onReshape, onContextMenu: a.edit?.onContextMenu as never, onOpen: a.edit?.onOpen as never, drawKind: kind, onDrawCommit: a.draw?.onDrawCommit,
    }));
  }
  if (plain.length > 0 || (kind && !polyDraw)) {
    out.push(shapesPlugin(plain, env.ink, {
      ...common, font: env.font, onMove: a.edit?.onMove, onReshape: a.edit?.onReshape, onContextMenu: a.edit?.onContextMenu, onOpen: a.edit?.onOpen,
      drawKind: polyDraw ? null : kind, onDrawCommit: a.draw?.onDrawCommit,
    }));
  }
  return out;
}
