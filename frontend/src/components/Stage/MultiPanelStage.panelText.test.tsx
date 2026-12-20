// An x-break row draws its plot title and ONE legend, and a facet panel of several series its own legend, with the
// plot's title and legend fonts (#1276), as the single plot does; a facet grid draws the plot title once above its panels,
// and the break row's one legend sits INSIDE its last panel, as the export puts it. Screen and export are pinned together as
// `tests/fixtures/wire/panel_text.json` (Python half: `tests/test_export_panel_text.py`). Expected texts are the sheet's
// own labels, by hand; a font is CSS px on screen and points (px x 0.75) in the request.
//
// Regenerate only after a DELIBERATE rule change:
//   PANEL_TEXT_FIXTURE_WRITE=1 npx vitest run src/components/Stage/MultiPanelStage.panelText.test.tsx
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../../lib/figureDocument";
import { buildStageFigureSpec } from "../../lib/figureSpecStage";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

const { MockUPlot } = vi.hoisted(() => ({
  MockUPlot: class {
    scales = { x: { min: 0, max: 1 } };
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  },
}));
vi.mock("uplot", () => ({ default: MockUPlot }));

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "panel_text.json");
const N = 12;
/** x = row with a gap after row 5; y "a" = row, "lvl" = row parity (two facet levels), "b" = 2 * row. */
const sheet = (): Dataset => ({
  id: "d1", name: "sheet",
  data: {
    time: Array.from({ length: N }, (_v, r) => (r < 6 ? r : r + 100)),
    values: Array.from({ length: N }, (_v, r) => [r, r % 2, 2 * r]),
    labels: ["a", "lvl", "b"], units: ["", "", ""], metadata: {},
  },
});

function Arranged() {
  const active = useActiveDataset();
  return <MultiPanelStage composition={useEffectiveComposition(active)} />;
}

function setup(layout: "break" | "facet", extra: object = {}): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [sheet()], activeId: "d1", xKey: null, yKeys: [0, 2], stackMode: false, history: [], future: [],
    plotTitle: "Two series", titleFont: { size: 20 }, legendFont: { size: 16 }, showLegend: true, ...extra,
    plotWindows: [{
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
      bg: "theme", linkGroup: null, pinned: false, view: defaultPlotView(),
      document: createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view: defaultPlotView() }),
    }],
    focusedWindowId: "w1",
  });
  if (layout === "break") useApp.getState().breakAtGaps("d1", [[5, 105]]);
  else useApp.getState().facetByColumn("d1", 1);
}

const request = () => buildStageFigureSpec(useApp.getState, useApp.getState().datasets[0], "panels", { fmt: "svg", style: "default", dpi: 100, title: useApp.getState().plotTitle, xLabel: "", yLabel: "" });
const legends = () => [...document.querySelectorAll(".qzk-legend")].map((l) => [...l.querySelectorAll(".qzk-legend-label")].map((t) => t.textContent));
const titles = () => [...document.querySelectorAll(".u-title")].map((t) => ({ text: t.textContent, size: (t as HTMLElement).style.fontSize }));
/** The legend's font size as the CSS resolves it: its own `--lg-fs` (a legend font), else the one its panel cell hands down. */
const legendPx = () => [...document.querySelectorAll(".qzk-legend")].map((l) => (l as HTMLElement).style.getPropertyValue("--lg-fs") || (l.parentElement?.closest<HTMLElement>("[style*='--lg-fs']")?.style.getPropertyValue("--lg-fs") ?? ""));

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(cleanup);

/** The panels of an x-break row: the host's children, but for its aria-hidden seam glyphs. */
const breakPanels = () => [...document.querySelectorAll<HTMLElement>(".qzk-stage > div:first-child > div")].filter((c) => !c.hasAttribute("aria-hidden"));

describe("an x-break row", () => {
  it("draws the plot title and one legend with their fonts", async () => {
    setup("break");
    render(<Arranged />);
    await waitFor(() => expect(legends()).toEqual([["a", "b"]]));
    expect(titles()).toEqual([{ text: "Two series", size: "20px" }]);
    expect(legendPx()).toEqual(["16px"]);
  });

  it("anchors its one legend inside the LAST panel, as the export does", async () => {
    setup("break");
    render(<Arranged />);
    await waitFor(() => expect(legends()).toEqual([["a", "b"]]));
    const panels = breakPanels();
    expect(panels).toHaveLength(2);
    const box = document.querySelector(".qzk-legend")!;
    expect(panels[1].contains(box)).toBe(true);
    expect(panels[0].contains(box)).toBe(false);
    expect(box.closest(".qzk-stage")).not.toBe(box.parentElement); // not a stage-corner box
  });

  it("draws no legend when the legend is off, and no title when there is none", async () => {
    setup("break", { showLegend: false, plotTitle: "" });
    render(<Arranged />);
    await new Promise((r) => setTimeout(r, 30));
    expect(legends()).toEqual([]);
    expect(titles()).toEqual([]);
  });
});

describe("a facet grid", () => {
  it("draws the plot title once above its panels, in the title font, and makes room for it", async () => {
    setup("facet");
    render(<Arranged />);
    await waitFor(() => expect(titles()).toEqual([{ text: "Two series", size: "20px" }]));
    const host = document.querySelector(".qzk-stage > div:first-child") as HTMLElement;
    const band = Number(/\+ ([\d.]+)px\)$/.exec(host.style.top)?.[1]); // top is `calc(<title top, clear of the dock> + band)`
    expect(band).toBeGreaterThan(20); // below the title band (`titleBandPx`), as the break row's
    expect(host.style.top).toContain("--qz-dock-clear"); // and below the floating toolbar, never under it
  });

  it("draws no title when there is none", async () => {
    setup("facet", { plotTitle: "  " });
    render(<Arranged />);
    await waitFor(() => expect(legends()).toEqual([["a", "b"], ["a", "b"]]));
    expect(titles()).toEqual([]);
  });

  it("draws a legend in each panel that holds several series", async () => {
    setup("facet");
    render(<Arranged />);
    await waitFor(() => expect(legends()).toEqual([["a", "b"], ["a", "b"]]));
    expect(legendPx()).toEqual(["16px", "16px"]);
  });

  it("draws none with the legend off", async () => {
    setup("facet", { showLegend: false });
    render(<Arranged />);
    await new Promise((r) => setTimeout(r, 30));
    expect(legends()).toEqual([]);
  });
});

describe("the wire fixture", () => {
  // A facet legend: with a legend font set, the request carries it and the export draws it as is; with none, both draw
  // the legend size minus 2 pt (the screen as `calc(var(--font-size) - 2.667px)`, the export as the preset's - 2).
  it("pins the screen's text and the export request together (the backend half renders the request)", async () => {
    const cases = [];
    for (const [name, layout, extra] of [["an x-break row", "break", {}], ["a facet grid", "facet", {}], ["a facet grid with the default legend font", "facet", { legendFont: undefined }]] as const) {
      setup(layout, extra);
      const view = render(<Arranged />);
      // Checked and snapshot in ONE step: a rebuild of the panels takes the legend away with its old cell and
      // `PanelFigureText` puts it back in the new one, so a legend seen by a wait can be gone one await later.
      const screen = await waitFor(() => {
        const seen = { titles: titles(), legends: legends(), legendPx: legendPx() };
        expect(seen.legends).toHaveLength(layout === "break" ? 1 : 2);
        expect(seen.titles).toHaveLength(1);
        return seen;
      });
      cases.push({ name, request: request(), screen });
      view.unmount();
    }
    const now = JSON.parse(JSON.stringify({ cases })) as unknown;
    if (process.env.PANEL_TEXT_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`);
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf-8")));
  });
});
