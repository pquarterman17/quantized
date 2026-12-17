// A bar filled with a colour map (F-1360): the direction table against the export's (`tests/fixtures/wire/bar_gradient.json`), the
// validation, and the canvas call that puts the ramp over each bar's OWN box.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { cleanGradient, gradientColours, gradientT, paintGradientRect } from "./barGradient";
import { cleanLookKeys } from "./barLook";
import { originBarLookFields } from "./originBarLook";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_gradient.json"), "utf8")) as {
  cases: { dir: number; u: number; v: number; t: number }[];
};
const RAMP = Array.from({ length: 256 }, (_, i) => `${(255 - i).toString(16).padStart(2, "0")}00${i.toString(16).padStart(2, "0")}`).join("");

describe("the direction table", () => {
  it("equals the export's at every pinned point", () => {
    for (const c of FIXTURE.cases) expect(gradientT(c.dir, c.u, c.v), `dir ${c.dir} at ${c.u},${c.v}`).toBeCloseTo(c.t, 6);
  });
});

describe("cleanGradient", () => {
  it("keeps a direction 0 to 7 with its 2 to 256 colours, lower-cased", () => {
    expect(cleanGradient({ dir: 3, stops: RAMP.toUpperCase() })).toEqual({ dir: 3, stops: RAMP });
    expect(gradientColours({ dir: 0, stops: "ff000000ff00" })).toEqual(["#ff0000", "#00ff00"]);
  });
  it.each([
    [{ dir: 8, stops: RAMP }], [{ dir: -1, stops: RAMP }], [{ dir: 1.5, stops: RAMP }], [{ dir: 0, stops: "ff0000" }], [{ dir: 0, stops: RAMP + "00" }],
    [{ dir: 0, stops: "zz0000zz0000" }], [{ dir: 0 }], ["x"], [null],
  ])("drops %j", (v) => {
    expect(cleanGradient(v)).toBeUndefined();
  });
  it("is a look key that validates on its own", () => {
    expect(cleanLookKeys({ fillGradient: { dir: 2, stops: RAMP } }).fillGradient).toEqual({ dir: 2, stops: RAMP });
    expect(cleanLookKeys({ fillGradient: { dir: 9, stops: RAMP } }).fillGradient).toBeUndefined();
  });
});

describe("an imported curve", () => {
  it("carries its gradient only with the gradient fill, and keeps no colour (the stored one is not what Origin draws)", () => {
    const f = originBarLookFields({ barFill: "gradient", barGradient: { dir: 0, stops: RAMP } });
    expect(f.fillGradient).toEqual({ dir: 0, stops: RAMP });
    expect(f.color).toBeUndefined();
    expect(originBarLookFields({ barGradient: { dir: 0, stops: RAMP } }).fillGradient).toBeUndefined();
    expect(originBarLookFields({ barFill: "gradient" }).fillGradient).toBeUndefined();
  });
});

describe("paintGradientRect", () => {
  function fakeCtx() {
    const calls: string[] = [];
    const stops: [number, string][] = [];
    const ctx = {
      save: () => calls.push("save"), restore: () => calls.push("restore"),
      translate: (x: number, y: number) => calls.push(`translate ${x} ${y}`), scale: (x: number, y: number) => calls.push(`scale ${x} ${y}`),
      createLinearGradient: (...a: number[]) => { calls.push(`line ${a.join(" ")}`); return { addColorStop: (p: number, c: string) => stops.push([p, c]) }; },
      fillRect: (...a: number[]) => calls.push(`fill ${a.join(" ")}`), set fillStyle(_v: unknown) { calls.push("fillStyle"); },
    } as unknown as CanvasRenderingContext2D;
    return { ctx, calls, stops };
  }
  it("draws the ramp over the unit box of the bar, entry 0 at the top for direction 0", () => {
    const { ctx, calls, stops } = fakeCtx();
    paintGradientRect(ctx, { dir: 0, stops: RAMP }, 10, 20, 30, 40);
    expect(calls).toEqual(["save", "translate 10 20", "scale 30 40", "line 0 0 0 1", "fillStyle", "fill 0 0 1 1", "restore"]);
    expect(stops[0]).toEqual([0, "#ff0000"]);
    expect(stops[stops.length - 1]).toEqual([1, "#0000ff"]);
  });
  it("reads a negative height as the rect it covers: the ramp does not flip for a negative bar", () => {
    const { ctx, calls } = fakeCtx();
    paintGradientRect(ctx, { dir: 0, stops: RAMP }, 10, 60, 30, -40);
    expect(calls[1]).toBe("translate 10 20");
    expect(calls[2]).toBe("scale 30 40");
  });
  it("draws a diagonal corner to corner of the unit box whatever the bar's shape", () => {
    const { ctx, calls } = fakeCtx();
    paintGradientRect(ctx, { dir: 4, stops: RAMP }, 0, 0, 10, 100);
    expect(calls).toContain("line 0 0 1 1");
  });
  it("draws nothing for an empty bar", () => {
    const { ctx, calls } = fakeCtx();
    const spy = vi.spyOn(ctx, "save");
    paintGradientRect(ctx, { dir: 0, stops: RAMP }, 0, 0, 0, 10);
    expect(calls).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("the Stat Stage carries and paints it", () => {
  const look = { color: "#000000", edgeColor: "#000000", edgeWidth: 0.132, fillGradient: { dir: 0, stops: RAMP } };
  it("keeps the gradient in a series' look and writes it on the wire", async () => {
    const { normalizeSeriesLooks, seriesLooksWire } = await import("./statSeriesLooks");
    const looks = normalizeSeriesLooks({ B: look });
    expect(looks?.B?.fillGradient).toEqual({ dir: 0, stops: RAMP });
    expect(seriesLooksWire(looks, ["B"])?.[0]?.fill_gradient).toEqual({ dir: 0, stops: RAMP });
  });
  it("paints the bar with the ramp and strokes its border", async () => {
    const { paintStatBar } = await import("../components/Stage/statBarPaint");
    const calls: string[] = [];
    const ctx = {
      save: () => calls.push("save"), restore: () => calls.push("restore"), translate: () => undefined, scale: () => undefined,
      createLinearGradient: () => ({ addColorStop: () => undefined }), fillRect: (...a: number[]) => calls.push(`fill ${a.join(" ")}`),
      strokeRect: (...a: number[]) => calls.push(`stroke ${a.join(" ")}`), set fillStyle(_v: unknown) { calls.push("fillStyle"); }, set strokeStyle(_v: unknown) { calls.push("strokeStyle"); }, set lineWidth(_v: number) { calls.push("lineWidth"); },
    } as unknown as CanvasRenderingContext2D;
    paintStatBar(ctx, "#000000", look, 10, 20, 30, 40);
    expect(calls).toContain("fill 0 0 1 1");
    expect(calls).toContain("stroke 10 20 30 40");
  });
});

describe("the X-Y stage paints it per bar from the boxes the bar builder records", () => {
  it("builds the bars when asked for the fill (uPlot asks before its own build), paints each box under the clip, keeps the border", async () => {
    const { applyLooks } = await import("./uplotBarLook");
    const { recordBars } = await import("./uplotBars");
    const built: string[] = [];
    const series = [{}, { width: 1, paths: (u: unknown, i: number, a: number, b: number) => { built.push(`${a}-${b}`); recordBars(u as never, i, [[10, 20, 30, 40], [50, 60, 30, 5]]); return {}; } }] as never[];
    const style = { bars: true as const, edgeColor: "#000000", fillGradient: { dir: 0, stops: RAMP } };
    applyLooks(series, [], { plotted: [0], seriesStyles: [style] } as never, ["#123456"], { isDarkBg: false, inkColor: "#000000" } as never);
    const def = series[1] as { fill: unknown; stroke: unknown };
    expect(typeof def.fill).toBe("function");
    const calls: string[] = [];
    const ctx = {
      save: () => calls.push("save"), restore: () => calls.push("restore"), beginPath: () => undefined, rect: (...a: number[]) => calls.push(`clip ${a.join(" ")}`), clip: () => undefined,
      translate: (x: number, y: number) => calls.push(`at ${x} ${y}`), scale: (x: number, y: number) => calls.push(`size ${x} ${y}`),
      createLinearGradient: () => ({ addColorStop: () => undefined }), fillRect: () => calls.push("fill"), set fillStyle(_v: unknown) { /* the gradient */ },
    };
    const u = { ctx, data: [[1, 2, 3]], bbox: { left: 5, top: 6, width: 200, height: 100 } } as never;
    expect((def.fill as (u: unknown, i: number) => unknown)(u, 1)).toBe("transparent");
    expect(built).toEqual(["0-2"]);
    expect(calls.filter((c) => c.startsWith("clip") || c.startsWith("at") || c.startsWith("size") || c === "fill")).toEqual(["clip 5 6 200 100", "at 10 20", "size 30 40", "fill", "at 50 60", "size 30 5", "fill"]);
    expect(def.stroke).toBe("#000000");
  });

  it("lays the pattern's lines over each ramp, the pattern alone with no plain fill under it (Catchment A to E)", async () => {
    const { applyLooks } = await import("./uplotBarLook");
    const { recordBars } = await import("./uplotBars");
    const series = [{}, { width: 1, paths: (u: unknown, i: number) => { recordBars(u as never, i, [[10, 20, 30, 40]]); return {}; } }] as never[];
    const style = { bars: true as const, edgeColor: "#000000", fillPattern: "forward" as const, fillGradient: { dir: 0, stops: RAMP } };
    applyLooks(series, [], { plotted: [0], seriesStyles: [style] } as never, ["#123456"], { isDarkBg: false, inkColor: "#000000" } as never);
    const def = series[1] as { fill: (u: unknown, i: number) => unknown };
    const calls: string[] = [];
    const ctx = {
      save: () => undefined, restore: () => undefined, beginPath: () => undefined, rect: () => undefined, clip: () => undefined, translate: () => undefined, scale: () => undefined,
      createLinearGradient: () => ({ addColorStop: () => undefined }), createPattern: () => "pattern",
      fillRect: (...a: number[]) => calls.push(a.length === 4 && a[2] !== 1 ? `box ${a.join(" ")}` : "ramp"), set fillStyle(v: unknown) { if (v === "pattern") calls.push("pattern style"); },
    };
    expect(def.fill({ ctx, data: [[1]], bbox: { left: 5, top: 6, width: 200, height: 100 } }, 1)).toBe("transparent");
    expect(calls).toEqual(["ramp", "pattern style", "box 10 20 30 40"]);
  });
});
