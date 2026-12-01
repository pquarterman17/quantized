// Wave 34 stat-look34 (C5): a faceted ridgeline names its groups once and titles its value axis once, on screen
// (the real `StatStagePlot`) and in the export request (`variantFacetSpec`), as the export figure draws one centred title.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StatDrawData } from "./statRender";
import { singleRidgeLegend } from "./statFacetRidge";
import { variantFacetSpec } from "./statFacetVariantExport";
import StatStagePlot from "./StatStagePlot";
import type { FacetDraw } from "./useStatStageCompute";

const painted: StatDrawData[] = [];
vi.mock("./statRender", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./statRender")>()),
  draw: (_c: unknown, _h: unknown, d: StatDrawData | null) => {
    if (d) painted.push(d);
  },
}));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function ridge(labels: string[], legend = true): StatDrawData {
  return {
    mode: "ridgeline", wire: { domain: [0, 1], groups: [] }, labels, groups: labels.map(() => [1, 2, 3]),
    overlap: 1, bw: "scott", valueLabel: "val facet", legend,
  } as unknown as StatDrawData;
}
const grid = (...sets: string[][]): FacetDraw[] => sets.map((l, i) => ({ label: `S${i + 1}`, draw: ridge(l) }));
const ALL = ["ctl", "low", "high"];
const BOX = { mode: "box", boxes: [], valueLabel: "v", groupLabel: "g" } as unknown as StatDrawData;

beforeEach(() => {
  painted.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
});

describe("a faceted ridgeline grid on screen", () => {
  it("paints the legend on the first panel only and no panel's own x title; one title sits under the grid", () => {
    render(<StatStagePlot draw={null} drawFacets={grid(ALL, ALL, ALL)} theme="dark" accent="violet" sel={null} right={0} />);
    const ridges = painted.filter((d) => d.mode === "ridgeline") as unknown as { legend: boolean; xTitle?: boolean }[];
    expect(ridges.length).toBeGreaterThanOrEqual(3);
    const last = ridges.slice(-3);
    expect(last.map((d) => d.legend)).toEqual([true, false, false]);
    expect(last.every((d) => d.xTitle === false)).toBe(true);
    expect(screen.getAllByTestId("stat-grid-x-title")).toHaveLength(1);
    expect(screen.getByTestId("stat-grid-x-title").textContent).toBe("val facet");
  });

  it("keeps every panel's own legend when the first panel cannot name every group", () => {
    render(<StatStagePlot draw={null} drawFacets={grid(["ctl", "low"], ALL)} theme="dark" accent="violet" sel={null} right={0} />);
    const last = (painted.slice(-2) as unknown as { legend: boolean }[]).map((d) => d.legend);
    expect(last).toEqual([true, true]);
  });

  it("draws no grid title for a grid of another kind", () => {
    render(<StatStagePlot draw={null} drawFacets={[{ label: "A", draw: BOX }, { label: "B", draw: BOX }]} theme="dark" accent="violet" sel={null} right={0} />);
    expect(screen.queryByTestId("stat-grid-x-title")).toBeNull();
  });
});

describe("a faceted ridgeline export request", () => {
  it("asks for the legend on the first panel only, with one x title", () => {
    const spec = variantFacetSpec(grid(ALL, ALL), "fd", "png")!;
    expect(spec.facets!.map((p) => (p.dist3 as { legend?: boolean }).legend)).toEqual([true, undefined]);
    expect(spec.x_label).toBe("val facet");
  });
  it("is the screen's own predicate: singleRidgeLegend leaves the panels alone when the first lacks a group", () => {
    const g = grid(["ctl"], ALL);
    expect(singleRidgeLegend(g)).toEqual(g);
  });
});
