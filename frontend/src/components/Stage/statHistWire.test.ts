// The Stat histogram's shared wire fixture (tests/fixtures/wire/stat_hist_opts.json, asserted by tests/test_stat_hist_wire.py):
// the saved options become the request the fixture names, and a response holding the hand counts becomes the draw the
// painter and the export read.
import { describe, expect, it } from "vitest";

import fixture from "../../../../tests/fixtures/wire/stat_hist_opts.json";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { histOptsOf, histWire } from "../../lib/statHistOpts";
import { optionsDraw } from "./statHistOptDraw";
import { stackWire } from "./statHistMulti";

interface Case {
  name: string; saved: object; wire: object; edges: number[]; raw: number[]; heights: number[]; cumulative?: number[]; note: string | null; caption: string;
}

describe.each(fixture.cases as Case[])("fixture case $name", (c) => {
  const opts = histOptsOf(cleanDist2Extra(c.saved));
  it("builds the request the server reads", () => {
    expect(histWire(opts)).toEqual(c.wire);
  });
  it("turns the response into the draw and the export request", () => {
    const response = { edges: c.edges, height: (c.wire as { height: string }).height, note: c.note, series: [{ counts: c.heights, ...(c.cumulative ? { cumulative: c.cumulative } : {}) }] };
    const d = optionsDraw(response, ["v"], "v", opts!);
    if (d.mode !== "histogram") throw new Error("histogram expected");
    expect(d.edges).toEqual(c.edges);
    expect(d.counts).toEqual(c.heights);
    expect(d.yCaption).toBe(c.caption);
    expect(d.note ?? null).toBe(c.note);
    expect(d.cumulative?.lines[0]).toEqual(c.cumulative);
    const dist3 = stackWire(d).dist3 as Record<string, unknown>;
    expect(dist3).toMatchObject({ type: "stack", stack: false, ...c.wire });
    expect(stackWire(d).y_label).toBe(c.caption);
  });
});
