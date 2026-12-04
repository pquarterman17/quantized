// The look of drop lines (wave 53): the rules from the fixture the export reads too (`tests/fixtures/wire/drop_look.json`, Python half
// `tests/test_calc_figure_drop_look.py`), the canvas painter's calls, and the wire round trip.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { cleanDropLook, dropFromWire, dropKeeps, dropWire } from "./symbolSanitize";
import { buildExportStyles } from "./exportStyles";
import { seriesStyleFromExport } from "./graphFormat";
import { dropLinePlugins } from "./uplotDropLines";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/drop_look.json"), "utf8")) as {
  look: { style: Record<string, unknown>; expect: { color: string | null; width: number | null; dash: string | null; every: number | null } | null }[];
  keeps: { every: number | null; rows: number[] }[];
};
const toStyle = (w: Record<string, unknown>) => ({ dropColor: w.drop_color, dropWidth: w.drop_width, dropDash: w.drop_dash, dropEvery: w.drop_every }) as never;

describe("drop look rules (shared fixture)", () => {
  for (const c of FIX.look) {
    it(`reads ${JSON.stringify(c.style)}`, () => {
      const got = cleanDropLook(toStyle(c.style));
      if (c.expect === null) expect(got).toBeNull();
      else expect({ color: null, width: null, dash: null, every: null, ...got }).toEqual(c.expect);
    });
  }
  for (const c of FIX.keeps) {
    it(`every ${c.every} keeps rows ${c.rows.join(",")}`, () => {
      expect(Array.from({ length: 10 }, (_, i) => i).filter((i) => dropKeeps(i, c.every ?? undefined))).toEqual(c.rows);
    });
  }
});

describe("drop look wire", () => {
  it("rides the export request only with drop lines, and a pinned style restores it", () => {
    const st = { dropLines: "both", dropColor: "#aa0000", dropWidth: 2, dropDash: "dashed", dropEvery: 3 } as const;
    const wire = buildExportStyles([0], { 0: st })[0]!;
    expect(wire).toMatchObject({ drop_lines: "both", drop_color: "#aa0000", drop_width: 2, drop_dash: "dashed", drop_every: 3 });
    expect(seriesStyleFromExport(wire)).toMatchObject(st);
    expect(dropWire({ dropColor: "#aa0000" })).toEqual({}); // a look without drop lines draws nothing
    expect(buildExportStyles([0], { 0: { dropLines: "x" } })[0]).not.toHaveProperty("drop_color");
    expect(dropFromWire({ drop_width: 99 })).toEqual({});
  });
});

/** A recording canvas: the calls that matter, in order. */
function paint(style: object, drops = 1) {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => calls.push(`${k}(${a.join(",")})`)),
    set: (t, k: string, v) => { t[k] = v; calls.push(`${k}=${Array.isArray(v) ? `[${(v as number[]).join(",")}]` : String(v)}`); return true; },
  });
  const u = {
    ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: (v: number) => v,
    data: [[0, 10, 20, 30, 40, 50], [5, 6, 7, 8, 9, 10]], series: [{}, { stroke: "#00f", scale: "y" }],
  };
  const [plugin] = dropLinePlugins([style] as never);
  // @ts-expect-error — a stub stands in for a uPlot instance
  plugin!.hooks.draw!(u);
  void drops;
  return calls;
}

describe("the canvas painter", () => {
  it("an untouched drop line makes exactly today's calls", () => {
    const calls = paint({ dropLines: "x" });
    expect(calls.filter((c) => /^(lineWidth|setLineDash|strokeStyle)/.test(c))).toEqual(["setLineDash(3,3)", "lineWidth=1", "strokeStyle=#00f"]);
    expect(calls.filter((c) => c.startsWith("lineTo"))).toHaveLength(6);
  });
  it("a look sets colour, width, dash and keeps every n-th point", () => {
    const calls = paint({ dropLines: "x", dropColor: "#aa0000", dropWidth: 2, dropDash: "dashed", dropEvery: 2 });
    expect(calls).toContain("strokeStyle=#aa0000");
    expect(calls).toContain("lineWidth=2");
    expect(calls).toContain("setLineDash(6,3)");
    expect(calls.filter((c) => c.startsWith("lineTo"))).toHaveLength(3);
  });
});
