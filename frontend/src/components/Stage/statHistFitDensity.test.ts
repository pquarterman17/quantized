// A histogram with a fitted curve draws the curve (a pdf) over DENSITY bars, as the exported figure does.
// The stage used to ask for counts, so the pdf lay flat along the bottom of a count axis.

import { afterEach, describe, expect, it, vi } from "vitest";

import { computeHistogramDraw } from "./statHistMulti";

const DATA = { time: [0, 1, 2, 3], values: [[1], [2], [2], [3]], labels: ["y"], units: [""], metadata: {} };

afterEach(() => vi.unstubAllGlobals());

/** The route's own rule: bars are a density only when the request asks for one. */
function server(bodies: Record<string, unknown>[]) {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { density?: boolean; fit?: string };
    bodies.push(body as Record<string, unknown>);
    const density = body.density === true;
    const fit = body.fit ? { dist: body.fit, x: [1, 2, 3], pdf: [0.2, 0.5, 0.2] } : undefined;
    return new Response(JSON.stringify({ edges: [1, 2, 3], counts: density ? [0.25, 0.75] : [1, 3], density, ...(fit ? { fit } : {}) }), { status: 200, headers: { "content-type": "application/json" } });
  }));
}

describe("a Stat histogram with a fit", () => {
  it("asks for a density, so the bars and the curve share the axis", async () => {
    const bodies: Record<string, unknown>[] = [];
    server(bodies);
    const d = await computeHistogramDraw(DATA, [0], ["y"], "fd", "norm", "y");
    expect(bodies[0]).toMatchObject({ fit: "norm", density: true });
    expect(d).toMatchObject({ mode: "histogram", density: true, counts: [0.25, 0.75] });
  });

  it("keeps counting when no curve is drawn", async () => {
    const bodies: Record<string, unknown>[] = [];
    server(bodies);
    const d = await computeHistogramDraw(DATA, [0], ["y"], "fd", null, "y");
    expect(bodies[0]).not.toHaveProperty("density");
    expect(d).toMatchObject({ density: false, counts: [1, 3] });
  });
});
