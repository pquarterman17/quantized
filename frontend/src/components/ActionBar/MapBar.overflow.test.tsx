// @vitest-environment jsdom
// Every group of the map set still works from More when the bar is too narrow to show it.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { mapViewFor } from "../../lib/mapView";
import { useParamDialog } from "../../store/paramDialog";
import { useApp } from "../../store/useApp";
import type { MapToolbarProps } from "../Stage/MapToolbar";
import MapBar from "./MapBar";
import { openBarMenu, row } from "./barTestkit";

const OVERFLOW = ["limits", "columns", "ops", "axes", "marks", "palette", "cuts"];
vi.mock("./useBarFit", () => ({ useBarFit: () => ({ compact: new Set(), more: new Set(OVERFLOW) }) }));

const props = (over: Partial<MapToolbarProps> = {}): MapToolbarProps => ({
  datasetId: "m", labels: ["x", "y", "z"], keys: [0, 1, 2], cmap: "viridis", cmapOptions: ["viridis"], logZ: false, contourOn: false,
  qAvailable: true, isAngular: true, isQ: false, gridable: true, boxDrawable: true, cutSpace: "angular", cutMode: "h", cutWidth: 2,
  cutWidthTooltip: "Cut width", rulerMode: "off", wedgeMode: "off", roiMode: "off", pickMode: "off", painted: null,
  onSetCutWidth: vi.fn(), onSetCutMode: vi.fn(), onKeyChange: vi.fn(), onCmapChange: vi.fn(), onToggleLogZ: vi.fn(), onToggleContour: vi.fn(),
  onAngular: vi.fn(), onQ: vi.fn(), onToggleRoi: vi.fn(), onTogglePick: vi.fn(), onToggleRuler: vi.fn(), onToggleWedge: vi.fn(),
  onProjection: vi.fn(), onExport: vi.fn(), ...over,
}) as unknown as MapToolbarProps;

/** Answer the open dialog. */
const answer = (values: Record<string, string>) => useParamDialog.getState().resolve?.(values);

describe("the map set in More", () => {
  it("sets the colour limits and the cut width of its own window", async () => {
    const p = props();
    render(<MapBar {...p} />);
    openBarMenu("More tools");
    fireEvent.click(row("Color limits…"));
    expect(useParamDialog.getState().title).toBe("Color limits");
    answer({ Minimum: "1", Maximum: "9" });
    await waitFor(() => expect(mapViewFor(useApp.getState().mapViews, "m").colorLimits).toEqual([1, 9]));
    openBarMenu("More tools");
    fireEvent.click(row("Cut width…"));
    answer({ width: "5" });
    await waitFor(() => expect(p.onSetCutWidth).toHaveBeenCalledWith(5));
  });

  it("gives every overflowed group at least one row", () => {
    render(<MapBar {...props()} />);
    const menu = openBarMenu("More tools");
    const labels = ["Color limits", "Map columns", "Map operations", "Map axes", "Intensity", "Colors", "Cuts"];
    const text = menu.textContent ?? "";
    for (const label of labels) expect(text).toContain(label);
    for (const name of [/^Color limits…/, /^X channel/, /^Map operations…/, /2θ\/ω/, /^Contours/, /^Colormap/, /^Cut width…/]) {
      expect(within(menu).queryAllByRole("menuitem", { name }).length + screen.queryAllByRole("menuitemcheckbox", { name }).length, String(name)).toBeGreaterThan(0);
    }
  });
});
