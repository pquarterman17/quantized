// falcon `fig_data`: the multi-panel stage spreads PATH_BUILDER_OPTS into buildOpts. A decoded step curve must get a
// REAL step builder there; the stage once passed none, so a step layer drew straight segments in a panel.
import { describe, expect, it, vi } from "vitest";

vi.mock("uplot", () => {
  const builder = (): (() => null) => () => null;
  return { default: { paths: { linear: builder, points: builder, stepped: builder } } };
});

import { PATH_BUILDER_OPTS } from "./uplotPaths";
import { buildOpts } from "./uplotOpts";
import type { PlotPayload } from "./plotdata";

const payload: PlotPayload = {
  data: [[0, 1, 2], [10, 20, 30]],
  series: [{ label: "M", unit: "emu" }],
  xLabel: "Field",
  xUnit: "Oe",
};
type S = { paths?: unknown };

describe("PATH_BUILDER_OPTS", () => {
  it("carries the linear, marker and all three step builders", () => {
    expect(Object.keys(PATH_BUILDER_OPTS).sort()).toEqual(
      ["linearPaths", "pointsPaths", "steppedPaths", "steppedPathsMid", "steppedPathsPre"],
    );
    expect(typeof PATH_BUILDER_OPTS.steppedPathsMid).toBe("function");
    expect(PATH_BUILDER_OPTS.steppedPaths).not.toBeUndefined();
    expect(PATH_BUILDER_OPTS.steppedPathsPre).not.toBeUndefined();
  });

  it("gives a step_mid / pre / post series its own step builder, never the linear one", () => {
    const want = { post: PATH_BUILDER_OPTS.steppedPaths, pre: PATH_BUILDER_OPTS.steppedPathsPre, mid: PATH_BUILDER_OPTS.steppedPathsMid };
    for (const step of ["post", "pre", "mid"] as const) {
      const opts = buildOpts(payload, {
        width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), seriesStyles: [{ step }], ...PATH_BUILDER_OPTS,
      } as unknown as Parameters<typeof buildOpts>[1]);
      const s = opts.series?.[1] as S;
      expect(s.paths).toBe(want[step]);
      expect(s.paths).not.toBe(PATH_BUILDER_OPTS.linearPaths);
    }
  });
});
