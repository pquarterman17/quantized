// What the Pareto stage puts on SCREEN at 80 % and 50 % and for the right axis title (#1357 follow-up): the
// real stage hook's settled draw painted by the real canvas painter, read back from a recording context.
// The dashed lines must sit at the first crossing of the level on the cumulative polyline (pandas'
// cumulative of the value counts; the polyline's vertices are at -0.5, 0.5, ... with a leading 0 %), mapped
// through the same pixels as the markers; the title is rotated, centred on the plot and right of it.
// The export half is `tests/test_stat_pareto_export_position.py`.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { draw } from "./statRender";
import { useStatStage } from "./useStatStage";

const COUNTS = [42, 27, 15, 9, 4]; // the specimen's 97 rows
const LEVELS = ["alpha", "beta", "gamma", "delta", "eps"];

function load() {
  const rows = COUNTS.flatMap((n, k) => Array.from({ length: n }, () => k));
  const ds: Dataset = {
    id: "p", name: "p.csv",
    data: { time: rows.map((_, i) => i), values: rows.map((k) => [1, k]), labels: ["value", "A"], units: ["", ""], metadata: {}, cat_levels: { 1: LEVELS } },
  };
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [ds], activeId: "p", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] });
}
const useWiredStage = () =>
  useStatStage({ active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks });

interface Painted { clips: number; dashed: number[][][]; arcs: number[][]; texts: { t: string; x: number; y: number; rot: number }[]; }

function paint(d: Parameters<typeof draw>[2]): Painted {
  const out: Painted = { clips: 0, dashed: [], arcs: [], texts: [] };
  let cur: number[][] | null = null;
  let dash = false;
  let origin = [0, 0];
  let rot = 0;
  const stack: { origin: number[]; rot: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "setLineDash") return (a: number[]) => { dash = a.length > 0; };
      if (k === "beginPath") return () => { cur = []; };
      if (k === "moveTo" || k === "lineTo") return (x: number, y: number) => cur?.push([x, y]);
      if (k === "stroke") return () => { if (dash && cur) out.dashed.push(cur); };
      if (k === "clip") return () => { out.clips += 1; };
      if (k === "arc") return (...a: number[]) => out.arcs.push(a);
      if (k === "save") return () => stack.push({ origin, rot });
      if (k === "restore") return () => { ({ origin, rot } = stack.pop() ?? { origin: [0, 0], rot: 0 }); };
      if (k === "translate") return (x: number, y: number) => { origin = [origin[0] + x, origin[1] + y]; };
      if (k === "rotate") return (a: number) => { rot += a; };
      if (k === "fillText") return (t: string, x: number, y: number) => out.texts.push({ t, x: origin[0] + x, y: origin[1] + y, rot });
      return () => ({ width: 10 });
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
  return out;
}

async function pareto(extra: Record<string, unknown>) {
  load();
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setMode("pareto"));
  act(() => hook.result.current.setGroupCol(1));
  act(() => hook.result.current.setDist2Extra(extra));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("pareto"));
  const d = hook.result.current.draw;
  if (d?.mode !== "pareto") throw new Error("not a pareto draw");
  return d;
}

beforeEach(() => useApp.setState({ statPicks: {} }));

describe("Pareto on screen", () => {
  it.each([80, 50])("the dashed lines meet the cumulative line at %s %% where pandas' first crossing puts them", async (p) => {
    const d = await pareto({ paretoCutoff: p });
    const painted = paint(d);
    expect(painted.dashed.length).toBe(2);
    // an independent cumulative percent of the counts (what pandas' value_counts().cumsum() / n gives)
    const n = COUNTS.reduce((a, b) => a + b, 0);
    const cum = COUNTS.map((_, i) => (COUNTS.slice(0, i + 1).reduce((a, b) => a + b, 0) / n) * 100);
    const k = cum.findIndex((c) => c >= p);
    const xs = [-0.5, ...cum.map((_, i) => i + 0.5)];
    const ys = [0, ...cum];
    const j = ys.findIndex((y) => y >= p);
    const xCross = xs[j - 1] + ((p - ys[j - 1]) / (ys[j] - ys[j - 1])) * (xs[j] - xs[j - 1]);
    expect(j).toBe(k + 1);
    // the pixel maps, read off the cumulative line's own markers: first (-0.5, 0 %) and last (4.5, 100 %)
    const [m0, m1] = [painted.arcs[0], painted.arcs[painted.arcs.length - 1]];
    const px = (x: number) => m0[0] + ((x + 0.5) / 5) * (m1[0] - m0[0]);
    const py = (y: number) => m0[1] + (y / 100) * (m1[1] - m0[1]);
    const [horizontal, vertical] = painted.dashed;
    expect(horizontal[0][0]).toBeCloseTo(px(xCross), 6); // the cumulative line's end ...
    expect(horizontal[0][1]).toBeCloseTo(py(p), 6);
    expect(horizontal[1][1]).toBeCloseTo(py(p), 6); // ... out to the right axis
    expect(vertical[0][0]).toBeCloseTo(px(xCross), 6);
    expect(vertical[1][0]).toBeCloseTo(px(xCross), 6);
    expect(vertical[0][1]).toBeCloseTo(py(p), 6);
    expect(vertical[1][1]).toBeCloseTo(py(0), 6); // down to the category axis
  });

  it("draws the cumulative line's end markers whole: nothing clips the corner points (wave 34 C2; the export is unclipped too)", async () => {
    const painted = paint(await pareto({}));
    expect(painted.clips).toBe(0); // the 0 % start and the 100 % end sit on the plot's corners
    const [first, last] = [painted.arcs[0], painted.arcs[painted.arcs.length - 1]];
    expect(first[2]).toBeGreaterThan(0); // a full circle each
    expect(last[4] - last[3]).toBeCloseTo(2 * Math.PI, 9);
  });

  it("the right axis title is drawn rotated, right of the plot and centred on it", async () => {
    const d = await pareto({ paretoCutoff: 80, paretoRightTitle: "Cumulative Frequency" });
    const { texts, arcs } = paint(d);
    const title = texts.filter((t) => t.t === "Cumulative Frequency");
    expect(title.length).toBe(1);
    expect(texts.some((t) => t.t === "Cumulative %")).toBe(false);
    const right = texts.find((t) => t.t === "100%")!.x - 7; // the percent labels sit 7 px right of the plot's edge
    expect(title[0].x).toBeGreaterThan(right + 10);
    expect(title[0].rot).toBeCloseTo(Math.PI / 2, 9);
    const mid = (arcs[0][1] + arcs[arcs.length - 1][1]) / 2; // the plot's vertical middle (0 % and 100 % ends)
    expect(title[0].y).toBeCloseTo(mid, 6);
    const dflt = paint(await pareto({ paretoCutoff: 80 }));
    expect(dflt.texts.some((t) => t.t === "Cumulative %")).toBe(true);
  });
});
