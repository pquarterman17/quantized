// A picture shows its own stage over the Map tab and nothing of the grid map's controls is left reachable under it: no map toolbar is
// rendered and the host of the placeholder map is inert (not in the tab order). A matrix keeps its toolbar, and the host leaves room for the
// matrix bar so the bar never covers the axis labels.
import { render, screen } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MapStage from "./MapStage";
import { MATRIX_BAR_PX } from "./MapMatrixBar";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const grid = (extra: Record<string, unknown>): Dataset => ({
  id: "g1", name: "g",
  data: { time: [0, 1, 0, 1], values: [[0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]], labels: ["X", "Y", "Z"], units: ["", "", ""], metadata: { is2D: true, map_shape: [2, 2], map_grid: "native", ...extra } },
});
const picture = { v: 1, png: "iVBORw0KGgo=", width: 8, height: 6, shownWidth: 8, shownHeight: 6, mode: "RGB", notes: [], x: [0, 8], y: [0, 6] };

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify({ x_axis: [0, 1], y_axis: [0, 1], z_grid: [[1, 2], [3, 4]], x: { label: "X", unit: "" }, y: { label: "Y", unit: "" }, z: { label: "Z", unit: "", min: 1, max: 4 } }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterAll(() => vi.unstubAllGlobals());
const load = (d: Dataset) => useApp.getState().loadWorkspace({ datasets: [d], activeId: d.id });
beforeEach(() => useApp.setState({ datasets: [] }));

describe("MapStage over a picture", () => {
  it("renders no map toolbar and leaves the placeholder's host inert", async () => {
    load(grid({ picture }));
    const { container } = render(<MapStage />);
    expect(await screen.findByRole("toolbar", { name: "Picture" })).toBeInTheDocument();
    expect(container.querySelector("[data-map-host]")?.hasAttribute("inert")).toBe(true);
    // the only controls left in the stage are the picture bar's
    const buttons = [...container.querySelectorAll("button")].filter((b) => !b.closest("[data-map-host]")).map((b) => b.textContent?.trim());
    expect(buttons).toEqual(["Set X and Y…", "Scale bar", "Add note…", "Grey matrix", "Export…"]);
  });

  it("a matrix keeps its toolbar, its host is not inert, and the host leaves room for the matrix bar", async () => {
    load(grid({}));
    const { container } = render(<MapStage />);
    expect(await screen.findByRole("button", { name: "Matrix" })).toBeInTheDocument();
    const host = container.querySelector<HTMLElement>("[data-map-host]")!;
    expect(host.hasAttribute("inert")).toBe(false);
    expect(host.style.bottom).toBe(`${8 + MATRIX_BAR_PX}px`);
    expect(screen.getAllByRole("button").some((b) => b.closest("[data-map-host]") === null && /⤓|Export/.test(b.getAttribute("aria-label") ?? b.title ?? ""))).toBe(true); // the map toolbar is there
  });

  it("a map without a matrix bar keeps its old room", async () => {
    load(grid({ map_grid: undefined }));
    const { container } = render(<MapStage />);
    await screen.findAllByRole("button");
    expect(container.querySelector<HTMLElement>("[data-map-host]")!.style.bottom).toBe("8px");
  });
});
