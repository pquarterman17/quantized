// The map toolbar and the 3-D view in a desktop window of their own.
import { act, cleanup, fireEvent, render, renderHook, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAP3D_PANEL_PREFS_KEY } from "../../lib/map3dPanelPrefs";
import { DEFAULT_MAP3D } from "../../lib/mapView3d";
import type { MapPayload } from "../../lib/mapdataFetch";
import { markFocused } from "../../lib/focusedDoc";
import { useApp } from "../../store/useApp";
import { openSecondWindow } from "../../test/secondWindow";
import Map3dStageView from "./Map3D/Map3dStageView";
import { useOrbit } from "./Map3D/useOrbit";
import MapToolbar, { type MapToolbarProps } from "./MapToolbar";
import { map3dPanelSettled, setMap3dPanelOpen } from "./useMap3dPanelOpen";

const props = (): MapToolbarProps =>
  ({
    datasetId: "d", painted: null, qAvailable: false, isAngular: false, isQ: false, onAngular: vi.fn(), onQ: vi.fn(),
    labels: ["x", "y", "z"], keys: [0, 1, 2], onKeyChange: vi.fn(), cmap: "viridis", cmapOptions: ["viridis"], onCmapChange: vi.fn(),
    logZ: false, onToggleLogZ: vi.fn(), contourOn: false, onToggleContour: vi.fn(), cutSpace: null, gridable: true, cutMode: "h",
    onSetCutMode: vi.fn(), cutWidth: 0, onSetCutWidth: vi.fn(), cutWidthTooltip: "", onProjection: vi.fn(),
    roiMode: "off", onToggleRoi: vi.fn(), rulerMode: "off", onToggleRuler: vi.fn(), wedgeMode: "off", onToggleWedge: vi.fn(), boxDrawable: false,
    pickMode: "off", onTogglePick: vi.fn(), onExport: vi.fn(),
  }) as MapToolbarProps;

const payload: MapPayload = {
  xAxis: [0, 1], yAxis: [0, 1], zGrid: [[1, 2], [3, 4]], xLabel: "x", xUnit: "", yLabel: "y", yUnit: "", zLabel: "z", zUnit: "", zMin: 1, zMax: 4,
};

let two: ReturnType<typeof openSecondWindow>;
beforeEach(() => {
  two = openSecondWindow();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear();
  setMap3dPanelOpen(false);
  map3dPanelSettled();
  useApp.setState({ layoutMode: "windows", mapViews: {} as never });
  markFocused(two.win.document);
});
afterEach(() => {
  cleanup();
  two.close();
  vi.useRealTimers();
});

describe("a map in a second window", () => {
  it("commits a pending turn of the 3-D view before an undo pressed there", () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const start = { ...DEFAULT_MAP3D };
    const { result } = renderHook(() => useOrbit(start, commit, start));
    act(() => result.current.onKeyDown({ key: "ArrowLeft", preventDefault() {}, stopPropagation() {} } as never));
    expect(commit).not.toHaveBeenCalled();
    act(() => void two.win.dispatchEvent(new two.win.KeyboardEvent("keydown", { key: "z", ctrlKey: true })));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("closes the compact Map tools menu on a press outside it there", () => {
    vi.spyOn(two.win.HTMLElement.prototype, "clientWidth", "get").mockReturnValue(411);
    vi.spyOn(two.win.HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
    two.host.className = "qzk-stage";
    render(<MapToolbar {...props()} />, { container: two.host });
    fireEvent.click(within(two.host).getByRole("button", { name: /Map tools/ }));
    expect(within(two.host).getByRole("toolbar", { name: "Map tools" })).toBeTruthy();
    const e = new two.win.Event("pointerdown", { bubbles: true });
    act(() => void two.win.document.body.dispatchEvent(e));
    expect(within(two.host).queryByRole("toolbar", { name: "Map tools" })).toBeNull();
  });

  it("closes the 3-D panel on Escape from the scene and gives focus to the button in that window", async () => {
    localStorage.setItem(MAP3D_PANEL_PREFS_KEY, JSON.stringify({ open: true }));
    useApp.getState().setMapView3d("d", { ...DEFAULT_MAP3D, kind: "surface" });
    two.host.className = "qzk-stage";
    render(
      <>
        <MapToolbar {...props()} />
        <Map3dStageView datasetId="d" payload={payload} fresh view3d={{ ...DEFAULT_MAP3D, kind: "surface" }} cmap="viridis" logZ={false} colorLimits={null} top={0} data={undefined} keys={[0, 1, 2]} />
      </>,
      { container: two.host },
    );
    await within(two.host).findByRole("group", { name: "3-D view" });
    fireEvent.keyDown(two.host.querySelector("[data-map3d-view]")!, { key: "Escape" });
    expect(two.win.document.activeElement).toBe(two.host.querySelector("[data-map3d-btn]"));
  });
});
