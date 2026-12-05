// An axis title longer than its axis is cut at the edge of the canvas (or runs into the next panel). uPlot draws it at one size, so this
// plugin sets the title's font a little smaller (to 60 %) just before each draw when its text is longer than the axis: the text is
// never changed, and a title that fits is drawn exactly as before.
import type uPlot from "uplot";

const MIN_SCALE = 0.6;

export function axisTitleFitPlugin(): uPlot.Plugin {
  const full = new WeakMap<uPlot.Axis, string>();
  return {
    hooks: {
      drawClear: (u: uPlot) => {
        for (const a of u.axes) {
          const lf = a.labelFont as unknown as [string, number] | undefined;
          if (!a.show || typeof a.label !== "string" || !a.label || !Array.isArray(lf) || typeof lf[0] !== "string") continue;
          const f0 = full.get(a) ?? lf[0];
          full.set(a, f0);
          u.ctx.font = f0;
          const w = u.ctx.measureText(a.label).width;
          const span = (a.side ?? 2) % 2 ? u.bbox.height : u.bbox.width;
          const k = w > span ? Math.max(MIN_SCALE, span / w) : 1;
          lf[0] = k < 1 ? f0.replace(/([\d.]+)px/, (_m, n: string) => `${(+n * k).toFixed(2)}px`) : f0;
        }
      },
    },
  };
}
