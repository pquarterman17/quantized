// A right-hand Y axis on the REAL stage hook (F-967): the saved picks put the right-hand columns on their own span, the draw says
// so, and the export carries the RAW values plus the spans (the server maps them), never the mapped ones. A plot with no pick is
// untouched, a "group by" pick leaves the assignment unused (a facet grid draws it in every panel, F-985), and a typed picks change is one write.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsViolin } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import type { StatPicks } from "../../lib/plotviewSanitize";
import type { Dataset } from "../../lib/types";
import { useStatStage, type UseStatStageParams } from "./useStatStage";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsViolin: vi.fn(),
  statsBox: vi.fn().mockRejectedValue(new Error("offline")),
}));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const A = [0.02, 0.03, 0.04, 0.05, 0.06];
const B = [0.3, 0.4, 0.5, 0.6, 0.65];
const C = [0.25, 0.45, 0.55, 0.62, 0.68];
const DS: Dataset = {
  id: "d1", name: "d",
  data: { time: [0, 1, 2, 3, 4], values: A.map((_, i) => [A[i], B[i], C[i]]), labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} },
};
const COLS = { group: null, group2: null, value: [0, "a"], facet: null, color: null } as StatPicks["cols"];

function hook(mode: "box" | "violin", extra: StatPicks["dist2Extra"], more: Partial<StatPicks> = {}, active: Dataset = DS) {
  const picks: StatPicks = { mode, cols: COLS, ...(extra ? { dist2Extra: extra } : {}), valueRange: [0.01, 0.07], ...more };
  const p: UseStatStageParams = { active, yKeys: [0, 1, 2], xKey: null, seriesOrder: null, seed: null, onSeedConsumed: vi.fn(), picks, onPicksChange: vi.fn() };
  return renderHook(() => useStatStage(p));
}

beforeEach(() => {
  vi.mocked(statsViolin).mockReset().mockImplementation(async (v: number[]) => ({ x: [Math.min(...v), Math.max(...v)], density: [1, 1], bandwidth: 1, quartiles: [v[1], v[2], v[3]], n: v.length }));
  vi.mocked(exportStatplotFigure).mockReset().mockResolvedValue(undefined);
});

describe("a box plot with two columns on the right", () => {
  const extra = { rightCols: [1, 2], rightRange: [0.2, 0.7] as [number, number], rightTitle: "Right", rightStep: 0.1 };
  it("draws them against their own span on the left span's frame, keeping the true stats", async () => {
    const { result } = hook("box", extra);
    await waitFor(() => expect(result.current.draw?.mode).toBe("box"));
    const d = result.current.draw as Extract<NonNullable<typeof result.current.draw>, { mode: "box" }>;
    expect(d.right).toMatchObject({ idx: [1, 2], lim: [0.2, 0.7], title: "Right", step: 0.1 });
    expect(d.view?.y).toEqual([0.01, 0.07]); // the left axis: the layer's range
    const k = 0.06 / 0.5;
    expect(d.boxes[1].median).toBeCloseTo(0.01 + (0.5 - 0.2) * k); // B's median 0.5 stands at 0.5 on the right axis
    expect(d.right?.trueBoxes[1].median).toBeCloseTo(0.5);
    expect(d.boxes[0].median).toBeCloseTo(0.04);
  });
  it("exports the raw values, the groups on the right and both spans", async () => {
    const { result } = hook("box", extra);
    await waitFor(() => expect((result.current.draw as { right?: unknown } | null)?.right).toBeTruthy());
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as unknown as { data: number[][]; y_domain: number[]; box_layout: { right: unknown } };
    expect(spec.data).toEqual([A, B, C]); // never the mapped values: the server maps them
    expect(spec.y_domain).toEqual([0.01, 0.07]);
    expect(spec.box_layout.right).toEqual({ on: [false, true, true], lim: [0.2, 0.7], title: "Right", step: 0.1 });
  });
});

describe("a violin plot with one column on the right", () => {
  it("maps that violin's kernel onto the left span", async () => {
    const { result } = hook("violin", { rightCols: [2], rightRange: [0.2, 0.7] });
    await waitFor(() => expect(result.current.draw?.mode).toBe("violin"));
    const d = result.current.draw as Extract<NonNullable<typeof result.current.draw>, { mode: "violin" }>;
    expect(d.right?.idx).toEqual([2]);
    expect(d.violins[2].x[0]).toBeCloseTo(0.01 + (0.25 - 0.2) * (0.06 / 0.5));
    expect(d.violins[0].x).toEqual([0.02, 0.06]);
  });
});

describe("what leaves the plot alone", () => {
  it("no pick: one axis, the draw and the request as they always were", async () => {
    const { result } = hook("box", undefined);
    await waitFor(() => expect(result.current.draw?.mode).toBe("box"));
    expect((result.current.draw as { right?: unknown }).right).toBeUndefined();
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as unknown as { box_layout?: unknown };
    expect(spec.box_layout).toBeUndefined();
  });
  it("a 'group by' pick has no column per box, so the assignment is not used", async () => {
    const levels: Dataset = { ...DS, channelTypes: { 1: "nominal" }, data: { ...DS.data, values: A.map((v, i) => [v, i < 2 ? 0 : 1, C[i]]) } };
    const withGroup = { group: [1, "b"], group2: null, value: [0, "a"], facet: null, color: null } as unknown as StatPicks["cols"];
    const { result } = hook("box", { rightCols: [1] }, { cols: withGroup }, levels);
    await waitFor(() => expect((result.current.draw as { boxes?: unknown[] } | null)?.boxes?.length).toBe(2)); // two levels: two boxes
    expect((result.current.draw as { right?: unknown }).right).toBeUndefined();
  });
  it("the plotted columns are offered to the control", async () => {
    const { result } = hook("box", undefined);
    await waitFor(() => expect(result.current.draw?.mode).toBe("box"));
    expect(result.current.plotted).toEqual([0, 1, 2]);
  });
});

describe("a facet grid with columns on the right (F-985)", () => {
  // columns a, b, c and a level column "g": rows 0-4 are level 0, rows 5-9 level 1, so each panel has its own values
  const A2 = [...A, ...A.map((v) => v + 0.01)];
  const B2 = [...B, ...B.map((v) => v + 0.2)];
  const C2 = [...C, ...C.map((v) => v + 0.2)];
  const FDS: Dataset = {
    ...DS, channelTypes: { 3: "nominal" },
    data: { time: A2.map((_, i) => i), values: A2.map((_, i) => [A2[i], B2[i], C2[i], i < 5 ? 0 : 1]), labels: ["a", "b", "c", "g"], units: ["", "", "", ""], metadata: {} },
  };
  const FCOLS = { group: null, group2: null, value: [0, "a"], facet: [3, "g"], color: null } as unknown as StatPicks["cols"];
  const facetHook = (extra: StatPicks["dist2Extra"]) => {
    const picks: StatPicks = { mode: "box", cols: FCOLS, dist2Extra: extra, valueRange: [0.01, 0.09] };
    const p: UseStatStageParams = { active: FDS, yKeys: [0, 1, 2], xKey: null, seriesOrder: null, seed: null, onSeedConsumed: vi.fn(), picks, onPicksChange: vi.fn() };
    return renderHook(() => useStatStage(p));
  };
  type Box = Extract<NonNullable<ReturnType<typeof useStatStage>["draw"]>, { mode: "box" }>;

  it("gives every panel its own right axis, over the typed span when there is one", async () => {
    const { result } = facetHook({ rightCols: [1, 2], rightRange: [0.2, 0.9], rightTitle: "Right" });
    await waitFor(() => expect(result.current.drawFacets?.length).toBe(2));
    for (const f of result.current.drawFacets ?? []) {
      const d = f.draw as Box;
      expect(d.right).toMatchObject({ idx: [1, 2], lim: [0.2, 0.9], title: "Right" });
      expect(d.view?.y?.[1]).toBeGreaterThan(d.view?.y?.[0] ?? Infinity); // its own left span: a grid autoscales each panel
      expect(d.right?.trueBoxes[1].median).toBeGreaterThan(0.2); // the true stats stay for the readouts
    }
  });

  it("autoscales each panel's right span over its own right-hand columns when none is typed", async () => {
    const { result } = facetHook({ rightCols: [1, 2] });
    await waitFor(() => expect(result.current.drawFacets?.length).toBe(2));
    const [p0, p1] = (result.current.drawFacets ?? []).map((f) => (f.draw as Box).right!.lim);
    expect(p1[0]).toBeGreaterThan(p0[0]); // the second level's values stand 0.2 higher
    expect(p1[1]).toBeGreaterThan(p0[1]);
  });

  it("exports each panel's raw values with its own flags and span", async () => {
    const { result } = facetHook({ rightCols: [1, 2], rightRange: [0.2, 0.9], rightStep: 0.1, rightTitle: "Right" });
    await waitFor(() => expect(result.current.drawFacets?.length).toBe(2));
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as unknown as { facets: { data: number[][]; y_domain: number[]; right: unknown }[] };
    expect(spec.facets).toHaveLength(2);
    expect(spec.facets[0].data).toEqual([A, B, C]); // raw, never the mapped values
    const drawn = (result.current.drawFacets ?? []).map((f) => (f.draw as Box).view?.y);
    expect(drawn[0]).not.toEqual(drawn[1]); // each panel keeps its own left span, as before
    spec.facets.forEach((f, i) => {
      expect(f.y_domain).toEqual(drawn[i]); // the screen's span is the figure's
      expect(f.right).toEqual({ on: [false, true, true], lim: [0.2, 0.9], title: "Right", step: 0.1 });
    });
  });

  it("a facet grid with no pick is untouched", async () => {
    const { result } = facetHook(undefined);
    await waitFor(() => expect(result.current.drawFacets?.length).toBe(2));
    expect((result.current.drawFacets?.[0].draw as { right?: unknown }).right).toBeUndefined();
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as unknown as { facets: { right?: unknown }[] };
    expect(spec.facets.every((f) => f.right === undefined)).toBe(true);
  });
});
