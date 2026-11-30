// The split histogram, split violin, paired and lollipop legends follow the plot's own legend setting
// (`PlotView.showLegend`), as the Bar's does (`statBarLegend.test.tsx`). One rule on both sides, pinned by
// `tests/fixtures/wire/stat_legend_rule.json` (Python half `tests/test_stat_legend_rule.py`): the legend is
// drawn only while the setting is on. Each case drives the real stage hook to its settled draw, paints it through
// the real `StatStagePlot` and the real painter, and exports it through the real exporter.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogramMulti } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import { statsRidgeline } from "../../lib/api/statsDist2";
import type { RidgelineWire } from "../../lib/statRidgeline";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import type { StatDrawData } from "./statRender";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsHistogramMulti: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));
const held = vi.hoisted(() => ({ painted: [] as unknown[], real: null as null | ((c: unknown, h: unknown, d: unknown) => void) }));
vi.mock("./statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("./statRender")>();
  held.real = real.draw as never;
  return { ...real, draw: (_c: unknown, _h: unknown, d: unknown) => void held.painted.push(d) };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const here = dirname(fileURLToPath(import.meta.url));
const wire = (name: string) => JSON.parse(readFileSync(join(here, `../../../../tests/fixtures/wire/${name}.json`), "utf-8"));
const FIX = wire("stat_legend_rule") as { cases: { name: string; kind: string; showLegend: boolean; drawn: boolean; names: string[] }[] };
const SPLIT = wire("stat_dist3_variants").cases.splitQuartiles as { request: { data: number[][] }; response: RidgelineWire };

/** Every text the real painter draws for `d`. */
function textsOf(d: StatDrawData): string[] {
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 40 }) : k === "fillText" ? (s: string) => texts.push(s) : () => undefined),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  held.real!({ getContext: () => ctx, width: 0, height: 0 }, { clientWidth: 600, clientHeight: 400 }, d);
  return texts;
}

const A = [1, 2, 3, 4, 5, 6];
const B = [2, 3.5, 4, 5, 7, 7.5];
const table = (labels: string[], rows: number[][], cat_levels: Record<number, string[]> = {}): Dataset => ({
  id: "lg", name: "legend.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels, units: labels.map(() => ""), metadata: {}, cat_levels } as DataStruct,
});
const pair = table(["col_alpha", "col_beta"], A.map((a, i) => [a, B[i]]));
const groups = SPLIT.request.data;
const split = table(["value", "g", "h"], groups.flatMap((g, i) => g.map((v) => [v, i >> 1, i & 1])), { 1: ["A", "B"], 2: ["lvl_low", "lvl_high"] });

type Setup = { ds: Dataset; pick: (s: ReturnType<typeof useStatStage>) => void; mode: StatDrawData["mode"] };
const SETUPS: Record<string, Setup> = {
  sideviolin: { ds: split, mode: "sideviolin", pick: (s) => { s.setMode("sideviolin"); s.setValueCol(0); s.setGroupCol(1); s.setGroup2Col(2); s.setDist2({ violinSide: "split" }); } },
  paired: { ds: pair, mode: "paired", pick: (s) => { s.setMode("paired"); s.setValueCol(0); s.setHistCols([1]); s.setDist2({ pairedDirection: true }); } },
  lollipop: { ds: split, mode: "lollipop", pick: (s) => { s.setMode("lollipop"); s.setValueCol(0); s.setGroupCol(1); s.setDist2({ lollipopWhisker: "sd" }); } },
  histogram: { ds: pair, mode: "histogram", pick: (s) => { s.setMode("histogram"); s.setValueCol(0); s.setHistCols([1]); } },
};

async function settled(kind: string, showLegend: boolean) {
  const { ds, pick, mode } = SETUPS[kind];
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [ds], activeId: ds.id, statMode: true, statPicks: {}, showLegend, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] } as never);
  const hook = renderHook(() => useStatStage({ active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks }));
  act(() => pick(hook.result.current));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe(mode));
  return hook;
}

beforeEach(() => {
  vi.resetAllMocks();
  held.painted.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsRidgeline).mockResolvedValue(SPLIT.response as never);
  vi.mocked(statsHistogramMulti).mockResolvedValue({ edges: [1, 3, 5, 7.5], series: [{ counts: [2, 2, 2] }, { counts: [1, 2, 3] }] } as never);
  document.documentElement.style.setProperty("--accent", "#7c5cff");
});

describe("the screen's legends follow the wire fixture", () => {
  for (const c of FIX.cases) {
    it(c.name, async () => {
      const hook = await settled(c.kind, c.showLegend);
      render(<StatStagePlot draw={hook.result.current.draw} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} showLegend={c.showLegend} />);
      const d = held.painted.at(-1) as StatDrawData & { showLegend?: boolean };
      expect(d.showLegend).toBe(c.showLegend);
      const texts = textsOf(d);
      for (const name of c.names) expect(texts.some((t) => t.includes(name)), name).toBe(c.drawn);
    });
  }
});

describe("the export carries the plot's legend setting, through the real exporter", () => {
  for (const kind of Object.keys(SETUPS)) {
    for (const showLegend of [true, false]) {
      it(`${kind}: legend ${showLegend ? "on sends no legend key" : "off sends legend: false"}`, async () => {
        const hook = await settled(kind, showLegend);
        await act(async () => { await hook.result.current.exportFigure("svg"); });
        const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
        const dist3 = spec.dist3 as { legend?: boolean } | null | undefined;
        expect(dist3?.legend).toBe(showLegend ? undefined : false);
      });
    }
  }

  it("a request that is on is the one it was before: no dist3 on an overlaid histogram", async () => {
    const hook = await settled("histogram", true);
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0].dist3).toBeUndefined();
  });
});

describe("a facet grid", () => {
  it("switches every panel's own legend with the setting, unlike the bar's first-panel key", async () => {
    const hook = await settled("paired", true);
    const d = hook.result.current.draw!;
    const facets = ["p", "q"].map((label) => ({ label, draw: d }));
    for (const showLegend of [true, false]) {
      held.painted.length = 0;
      render(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} showLegend={showLegend} />);
      expect(held.painted.map((p) => (p as { showLegend?: boolean }).showLegend)).toEqual([showLegend, showLegend]);
    }
  });
});
