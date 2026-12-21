// The side-panel rules: automatic defaults by window width, the user's own
// choice winning (and surviving a resize), the choice persisting in the prefs,
// and a new selection opening the Inspector over the plot while it is an
// automatic strip.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { panelPrefsSlot, resetPanelChoices } from "../../lib/panelPrefs";
import { resetPanelOverlayForTests, resolveCollapsed, usePanelOverlay } from "../../store/panelLayout";
import { clearAllSelection, selectPlotObject } from "../../store/plotSelectionHooks";
import { useApp } from "../../store/useApp";
import { usePanelLayout } from "./usePanelLayout";

function setWidth(w: number): void {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  act(() => void window.dispatchEvent(new Event("resize")));
}

beforeEach(() => {
  localStorage.clear();
  resetPanelOverlayForTests();
  clearAllSelection();
  useApp.setState({ leftCollapsed: false, rightCollapsed: false });
});
afterEach(() => setWidth(1024));

describe("resolveCollapsed", () => {
  it("starts the Inspector as a strip below 1440 px and the Library below 1100 px", () => {
    expect(resolveCollapsed("auto", "right", 1439)).toBe(true);
    expect(resolveCollapsed("auto", "right", 1440)).toBe(false);
    expect(resolveCollapsed("auto", "left", 1099)).toBe(true);
    expect(resolveCollapsed("auto", "left", 1100)).toBe(false);
  });
  it("a stored choice ignores the width", () => {
    expect(resolveCollapsed("docked", "right", 800)).toBe(false);
    expect(resolveCollapsed("strip", "left", 2000)).toBe(true);
  });
});

describe("usePanelLayout", () => {
  it("applies the automatic rules at each width", () => {
    setWidth(1280);
    renderHook(() => usePanelLayout(true));
    expect(useApp.getState()).toMatchObject({ leftCollapsed: false, rightCollapsed: true });
    setWidth(1000);
    expect(useApp.getState()).toMatchObject({ leftCollapsed: true, rightCollapsed: true });
    setWidth(1600);
    expect(useApp.getState()).toMatchObject({ leftCollapsed: false, rightCollapsed: true }); // nothing selected: still a strip
  });

  it("nothing selected: a strip at every width; a selection docks it on a wide window, not on a narrow one", () => {
    setWidth(1920);
    renderHook(() => usePanelLayout(true));
    expect(useApp.getState().rightCollapsed).toBe(true);
    act(() => selectPlotObject({ kind: "legend" }));
    expect(useApp.getState().rightCollapsed).toBe(false);
    expect(usePanelOverlay.getState().panel).toBeNull();
    act(() => clearAllSelection());
    expect(useApp.getState().rightCollapsed).toBe(true);
    setWidth(1280);
    act(() => selectPlotObject({ kind: "legend" }));
    expect(useApp.getState().rightCollapsed).toBe(true); // narrow: a drop-over instead
    expect(usePanelOverlay.getState().panel).toBe("right");
  });

  it("an Inspector the user collapsed by hand stays collapsed when something is selected", () => {
    setWidth(1920);
    renderHook(() => usePanelLayout(true));
    act(() => selectPlotObject({ kind: "legend" }));
    act(() => useApp.getState().toggleRight());
    expect(panelPrefsSlot.load().right).toBe("strip");
    act(() => clearAllSelection());
    act(() => selectPlotObject({ kind: "axis", axis: "x" }));
    expect(useApp.getState().rightCollapsed).toBe(true);
  });

  it("a hand-made dock wins: the choice is stored and a resize does not undo it", () => {
    setWidth(1280);
    renderHook(() => usePanelLayout(true));
    expect(useApp.getState().rightCollapsed).toBe(true);
    act(() => useApp.getState().toggleRight()); // the user pins the Inspector
    expect(useApp.getState().rightCollapsed).toBe(false);
    expect(panelPrefsSlot.load().right).toBe("docked");
    expect(JSON.parse(localStorage.getItem("qz.panelPrefs") ?? "{}").right).toBe("docked");
    setWidth(1000);
    expect(useApp.getState().rightCollapsed).toBe(false); // narrower window, still docked
    expect(panelPrefsSlot.load().left).toBe("auto"); // the other panel still follows the rules
    expect(useApp.getState().leftCollapsed).toBe(true);
  });

  it("a hand-made collapse wins on a wide window", () => {
    setWidth(1920);
    renderHook(() => usePanelLayout(true));
    act(() => useApp.getState().toggleLeft());
    expect(panelPrefsSlot.load().left).toBe("strip");
    setWidth(1700);
    expect(useApp.getState().leftCollapsed).toBe(true);
  });

  it("starts from the stored choice, not the rules", () => {
    panelPrefsSlot.save({ ...panelPrefsSlot.load(), left: "strip", right: "docked" });
    setWidth(1920);
    renderHook(() => usePanelLayout(true));
    expect(useApp.getState()).toMatchObject({ leftCollapsed: true, rightCollapsed: false });
  });

  it("Panels: automatic hands both panels back to the rules", () => {
    setWidth(1280);
    renderHook(() => usePanelLayout(true));
    act(() => useApp.getState().toggleRight());
    expect(useApp.getState().rightCollapsed).toBe(false);
    act(() => resetPanelChoices());
    expect(panelPrefsSlot.load()).toMatchObject({ left: "auto", right: "auto" });
    expect(useApp.getState().rightCollapsed).toBe(true);
  });

  it("opens the Inspector over the plot when a plot object is selected while it is an automatic strip", () => {
    setWidth(1280);
    renderHook(() => usePanelLayout(true));
    expect(usePanelOverlay.getState().panel).toBeNull(); // nothing selected: stays a strip
    act(() => selectPlotObject({ kind: "axis", axis: "x" }));
    expect(usePanelOverlay.getState().panel).toBe("right");
    expect(useApp.getState().rightCollapsed).toBe(true); // the grid did not change
  });

  it("does not open over the plot when the user chose the strip, or the Inspector is not available", () => {
    setWidth(1280);
    panelPrefsSlot.save({ ...panelPrefsSlot.load(), right: "strip" });
    const strip = renderHook(() => usePanelLayout(true));
    act(() => selectPlotObject({ kind: "legend" }));
    expect(usePanelOverlay.getState().panel).toBeNull();
    strip.unmount();
    act(() => clearAllSelection());
    act(() => resetPanelChoices());
    renderHook(() => usePanelLayout(false));
    act(() => selectPlotObject({ kind: "legend" }));
    expect(usePanelOverlay.getState().panel).toBeNull();
  });
});
