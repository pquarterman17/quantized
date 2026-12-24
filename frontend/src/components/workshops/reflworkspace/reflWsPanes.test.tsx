import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { searchHelpItems } from "../../../lib/helpContent";
import { WINDOW_HELP_ITEMS } from "../../../lib/windowHelp";
import PlotsPane from "./PlotsPane";
import ResultsPane from "./ResultsPane";
import SldPane from "./SldPane";
import { STATUS_HELP_TOPIC } from "./StatusChip";
import { fromFitResult, sldChips, sldPanel, type WsResultLike } from "./reflWsPlots";
import type { StripPair } from "./useReflWsStrip";

const { plots, MockUPlot } = vi.hoisted(() => {
  const plots: InstanceType<typeof MockUPlot>[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    label: string;
    constructor(
      public opts: { series: { stroke?: unknown }[]; bands?: unknown[]; legend?: { show?: boolean }; axes?: { splits?: () => number[] }[] },
      public data: unknown[],
      host: HTMLElement,
    ) {
      this.label = host.getAttribute("aria-label") ?? "";
      plots.push(this);
    }
    setScale() {}
    setSize() {}
    destroy() {
      plots.splice(plots.indexOf(this), 1);
    }
  }
  return { plots, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const input = fromFitResult(mock as unknown as WsResultLike);
const result = mock as unknown as ReflFitResult;
const ctx = { layerIds: ["a", "b", "c"], layerNames: ["Air", "Ni", "Si"] };

describe("PlotsPane", () => {
  it("draws the data sets on one plot with the residual strip under it, and a chip per data set", () => {
    render(<PlotsPane input={input} />);
    const chips = screen.getAllByTestId("ws-plot-chip");
    expect(chips.map((c) => c.getAttribute("title"))).toEqual(["S1 (++, --)", "S2 ×10⁻¹ (++, --)"]);
    const rPlot = plots.find((p) => p.label === "data and model")!;
    const strip = plots.find((p) => p.label === "residuals")!;
    expect(rPlot.data).toHaveLength(1 + 8);
    expect(strip.data).toHaveLength(1 + 4);
    expect(rPlot.opts.legend?.show).toBe(false); // nothing in the plot names the curves: the chips do
    // one zero line per data set, each labelled while the labels fit; where they would touch, fewer are written
    const at = (gap: number) => (strip.opts.axes?.[1].splits as unknown as (u: unknown) => number[])({ valToPos: (v: number) => (-v / 6) * gap });
    expect(at(40)).toHaveLength(2);
    expect(at(6)).toHaveLength(1);
    expect(screen.getByTestId("ws-residual-chip").textContent).toBe("residual σ · offset 6");
  });

  it("says what to do before a fit", () => {
    render(<PlotsPane input={null} />);
    expect(screen.getByText(/Run the fit/)).toBeTruthy();
  });
});

describe("SldPane", () => {
  it("draws the nuclear SLD and one magnetic line per data set, keyed by chips", () => {
    render(<SldPane input={input} />);
    const lines = sldChips(input).length;
    expect(screen.getAllByTestId("ws-plot-chip")).toHaveLength(lines);
    expect(plots.find((p) => p.label === "SLD profile")!.data).toHaveLength(1 + lines);
  });
});

describe("the selected layer on the SLD profile", () => {
  // The substrate has no lower edge and the ambient no upper one: each is shaded to the edge of the plot.
  it.each([["substrate", "si", [0, 50]], ["film", "ni", [50, 150]], ["ambient", "air", [150, 400]]])("shades the %s", (_name, id, [from, to]) => {
    const layer = (key: string, a: number, b: number) => ({ key, layerId: key, name: key, kind: "film" as const, from: a, to: b });
    const strips = { first: { layers: [layer("si", -Infinity, 0), layer("ni", 0, 100), layer("air", 100, Infinity)] }, second: null } as unknown as StripPair;
    const { rerender } = render(<SldPane input={input} strips={strips} selectedLayerId={id} />);
    const plot = plots.find((p) => p.label === "SLD profile")!;
    const rects: number[][] = [];
    const ctx = { save() {}, restore() {}, fillRect: (x: number, _y: number, w: number) => rects.push([x, x + w]) };
    const u = { ctx, root: document.body, bbox: { left: 0, top: 0, width: 400, height: 100 }, scales: { x: { min: -50, max: 350 } }, valToPos: (v: number) => v + 50 };
    for (const hook of (plot.opts as unknown as { hooks: { drawClear?: ((u: unknown) => void)[] } }).hooks.drawClear ?? []) hook(u);
    expect(rects).toEqual([[from, to]]);
    rerender(<SldPane input={input} strips={structuredClone(strips)} selectedLayerId={id} />);
    expect(plots).toContain(plot); // the same layers in a new strip: not rebuilt
  });
});

describe("the angle strip under the SLD profile", () => {
  it("is titled with its unit alone (its chip says angle): a longer title wraps and is cut at this height", () => {
    const at = (deg: number, stack: string) => ({ set: "S1", stack, z: [0, 100], nuclear: [2, 2], magnetic: [1, 1], angle: [deg, deg] });
    render(<SldPane input={{ ...input, magnetic: [at(0, "stack 1"), at(40, "stack 2")] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Magnetisation angle along the depth" }));
    const axes = plots.find((p) => p.label === "magnetisation angle")!.opts.axes as { label?: string }[];
    expect(axes[1].label).toBe("°");
  });
});

describe("ResultsPane", () => {
  it("names the two stacks of a mixture in the SLD profile key, each share in its tooltip (the key stays on one row)", () => {
    const stacked = { ...input, sld: [{ ...input.sld[0], stack: "stack 1 · 74.5 %" }, { ...input.sld[0], stack: "stack 2 · 25.5 %" }] };
    render(<SldPane input={stacked} />);
    const chips = screen.getAllByTestId("ws-plot-chip");
    expect(chips.some((c) => / 1$/.test(c.textContent ?? "") && /stack 1 · 74\.5 %/.test(c.getAttribute("title") ?? ""))).toBe(true);
    expect(chips.some((c) => / 2$/.test(c.textContent ?? "") && /stack 2 · 25\.5 %/.test(c.getAttribute("title") ?? ""))).toBe(true);
    const keyed = sldChips(stacked).map((c) => c.index);
    expect(sldChips(stacked).map((c) => !!c.dash)).toEqual([false, true]); // the second stack is dashed
    expect(sldPanel(stacked)!.looks.map((x) => x.index)).toEqual(keyed);
  });

  it("shows derived parameters without an error and opens the messages from the one chip", () => {
    render(<ResultsPane result={result} running={false} stale={false} error={null} context={ctx} />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const rows = screen.getAllByTestId("ws-param-row");
    expect(rows).toHaveLength(4);
    const errs = screen.getAllByTestId("ws-param-err").map((e) => e.textContent);
    expect(errs[0]).toMatch(/^± /);
    expect(errs[3]).toBe("derived");
    const chip = screen.getByTestId("ws-status-chip");
    expect(chip.getAttribute("data-state")).toBe("good");
    expect(within(screen.getByTestId("ws-messages")).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Help for fit status/ })).toHaveLength(1);
  });

  it("marks a stale fit and disables what would use it", () => {
    render(<ResultsPane result={result} running={false} stale error={null} context={ctx} actions={{ onAddCurves: () => undefined }} />);
    expect(screen.getByTestId("ws-status-chip").getAttribute("data-state")).toBe("stale");
    fireEvent.click(screen.getByRole("button", { name: "Send to" }));
    expect((screen.getByRole("button", { name: "Curves" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Apply to model" })).toBeNull();
  });
});

describe("help", () => {
  it("finds the four workspace notes from the window's help", () => {
    const found = searchHelpItems(WINDOW_HELP_ITEMS, STATUS_HELP_TOPIC).map((h) => h.key);
    expect(found).toContain("window-note.refl-status");
    const all = searchHelpItems(WINDOW_HELP_ITEMS, "Reflectivity").map((h) => h.key);
    for (const id of ["refl-model", "refl-constraints", "refl-status", "refl-results"]) expect(all).toContain(`window-note.${id}`);
  });
});
