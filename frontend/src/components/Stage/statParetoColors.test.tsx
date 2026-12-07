// The Pareto's opt-in bar and line colours: the canvas paints them, the export request carries them, the control
// sets and clears them through the stage's own option store, and an Origin page's decoded colours arrive as the
// same picks. Pinned to `tests/fixtures/wire/stat_pareto_colors.json` (Python half: `tests/test_stat_pareto_colors.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { paretoStatState } from "../../lib/originParetoState";
import type { Dataset } from "../../lib/types";
import StatParetoColors from "./StatParetoColors";
import { computeParetoDraw, paretoExportSpec } from "./statParetoDraw";
import { draw } from "./statRender";
import type { StatStageState } from "./useStatStageTypes";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_pareto_colors.json"), "utf-8")) as {
  bar_color: string; line_color: string; bar_rgb: number[]; line_rgb: number[];
};
const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const DATA = { time: [0, 1, 2, 3], values: [[1], [1], [1], [1]], labels: ["v"], units: [""], metadata: {}, cat_levels: {} } as never;
function pareto(extra?: object) {
  const d = computeParetoDraw({ ...(DATA as object), cat_levels: { 0: ["a", "b"] } } as never, { catCol: 0, valueCol: 0, sum: false, table: false, valueLabel: "v", groupLabel: "g", extra: extra as never });
  return { ...d, series: { ...d.series, labels: ["a", "b"] } };
}
function paintColors(d: ReturnType<typeof pareto>) {
  const seen = { bar: "", line: "", lineStroke: "" };
  let fill = "";
  let stroke = "";
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "fillRect") return () => { seen.bar ||= fill; };
      if (k === "arc") return () => { seen.line ||= fill; seen.lineStroke ||= stroke; }; // a marker: filled and stroked in the line colour
      return () => ({ width: 10 });
    },
    set(_t, k: string, v) { if (k === "fillStyle") fill = String(v); if (k === "strokeStyle") { stroke = String(v); } return true; },
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
  return seen;
}

describe("Pareto colours", () => {
  it("the fixture's RGB triples are its hex strings", () => {
    expect(hex(FIX.bar_rgb)).toBe(FIX.bar_color);
    expect(hex(FIX.line_rgb)).toBe(FIX.line_color);
  });
  it("paints the bars and the cumulative line in the picked colours and exports the same hex", () => {
    const d = pareto({ paretoBarColor: FIX.bar_color, paretoLineColor: FIX.line_color });
    const seen = paintColors(d);
    expect(seen.bar).toBe(FIX.bar_color); // the first fillRect is a bar
    expect(seen.line).toBe(FIX.line_color); // the markers of the cumulative line
    expect(seen.lineStroke).toBe(FIX.line_color);
    const spec = paretoExportSpec(d, "png");
    expect(spec.dist3).toMatchObject({ bar_color: FIX.bar_color, line_color: FIX.line_color });
  });
  it("draws and exports the theme colours when none is picked, as before", () => {
    const d = pareto();
    expect(d.barColor).toBeUndefined();
    expect(paintColors(d).bar).not.toBe(FIX.bar_color);
    const spec = paretoExportSpec(d, "png");
    expect(spec.dist3).toMatchObject({ bar_color: expect.stringMatching(/^#[0-9a-f]{6}$/i), line_color: expect.stringMatching(/^#[0-9a-f]{6}$/i) });
  });
  it("keeps only a #rrggbb colour from a saved file", () => {
    expect(cleanDist2Extra({ paretoBarColor: "#DC1E1E", paretoLineColor: "red" })).toEqual({ paretoBarColor: "#dc1e1e" });
    expect(cleanDist2Extra({ paretoBarColor: "oklch(0.7 0.1 10)" })).toEqual({});
  });
  it("the controls set a colour, and the back button clears it", async () => {
    const setDist2Extra = vi.fn();
    const st = { dist2: { extra: { paretoBarColor: FIX.bar_color } }, setDist2Extra } as unknown as StatStageState;
    render(<StatParetoColors st={st} />);
    expect((screen.getByLabelText("Pareto bar colour") as HTMLInputElement).value).toBe(FIX.bar_color);
    await userEvent.click(screen.getByRole("button", { name: /Pareto bar colour: back/ }));
    expect(setDist2Extra).toHaveBeenCalledWith({ paretoBarColor: undefined });
    expect(screen.queryByRole("button", { name: /Pareto line colour: back/ })).toBeNull(); // nothing to clear
  });
  it("an Origin page's decoded colours become the stage's picks; none decoded adds none", () => {
    const ds = { id: "d", name: "d", data: { time: [0, 1], values: [[1], [2]], labels: ["B"], units: [""], metadata: { origin_book: "Raw@2", origin_text_columns: { A: ["a", "b"] } } } } as unknown as Dataset;
    const curve = { book: "Raw@2", x: "A", y: "B" } as never;
    const withColors = paretoStatState(curve, ds, ["B"], { pareto_bar_color: FIX.bar_color, pareto_line_color: FIX.line_color });
    expect(withColors.statPicks?.dist2Extra).toEqual({ paretoBarColor: FIX.bar_color, paretoLineColor: FIX.line_color });
    expect(paretoStatState(curve, ds, ["B"], {}).statPicks?.dist2Extra).toBeUndefined();
  });
});
