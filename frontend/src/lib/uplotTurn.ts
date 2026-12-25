// The overlay half of horizontal bars (lib/uplotOrient.ts has the notes):
// the wrapper that hands a turned plot's overlay draw hooks its upright view
// (the view itself, its canvas context and frame are in lib/uplotTurnView.ts,
// which the overlay editors share). Moved
// verbatim out of lib/uplotOrient.ts in bundle diet slice 27
// (plans/BUNDLE_HEADROOM.md). A LAZY chunk: `orientPlugins` there reads it
// once loaded, and that module starts the load at app startup.
import type uPlot from "uplot";

import { isTurned, turnedFrame, uprightView } from "./uplotTurnView";

export { turnedFrame, uprightView };

const DRAW_HOOKS = new Set(["draw", "drawClear", "drawAxes", "drawSeries"]);

// A SERIES path builder is not a draw hook: uPlot calls it with the plot itself and strokes what it returns. One written
// for an upright plot puts a point at (position of x, position of y); on a turned plot uPlot's position of x runs down
// the canvas and the position of y across it, so the point belongs at (position of y, position of x). Every coordinate
// of the path swaps: a mirror about the diagonal, one matrix for the stroke, the fill and the clip.
const MIRROR = { a: 0, b: 1, c: 1, d: 0, e: 0, f: 0 };
const mirrored = <P,>(p: P): P => {
  if (!(p instanceof Path2D)) return p; // null, or uPlot's per-colour map (no builder of ours returns one)
  const out = new Path2D();
  out.addPath(p, MIRROR);
  return out as P;
};

/** `paths`, built for an upright plot, as the turned plot draws them (`orientPaths` in lib/uplotOrient.ts). */
export function turnedPaths(paths: uPlot.Series.Paths | null): uPlot.Series.Paths | null {
  return paths && { ...paths, stroke: mirrored(paths.stroke), fill: mirrored(paths.fill), clip: mirrored(paths.clip), band: mirrored(paths.band) };
}


/** `plugins` with their draw hooks given the upright view of a turned plot
 *  (lib/uplotOrient.ts's notes); `orientPlugins` there calls this only when
 *  the plot has horizontal bars. */
export function turnPlugins(plugins: uPlot.Plugin[]): uPlot.Plugin[] {
  return plugins.map((plugin) => {
    if ((plugin as { rawPixels?: boolean }).rawPixels) return plugin; // works in plot-area px (lib/uplotPointer.ts)
    const hooks: Record<string, unknown> = {};
    for (const [name, hook] of Object.entries(plugin.hooks)) {
      if (!DRAW_HOOKS.has(name) || typeof hook !== "function") {
        hooks[name] = hook;
        continue;
      }
      const draw = hook as (u: uPlot, ...rest: unknown[]) => void;
      hooks[name] = (u: uPlot, ...rest: unknown[]) => {
        if (!isTurned(u)) return draw(u, ...rest);
        const [ma, mb, mc, md, me, mf] = turnedFrame(u).matrix;
        u.ctx.save();
        u.ctx.transform(ma, mb, mc, md, me, mf);
        try {
          draw(uprightView(u), ...rest);
        } finally {
          u.ctx.restore();
        }
      };
    }
    return { ...plugin, hooks: hooks as uPlot.Plugin["hooks"] };
  });
}
