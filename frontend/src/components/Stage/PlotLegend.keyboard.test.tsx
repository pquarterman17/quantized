// The legend's click-to-hide entries were mouse-only (a clickable row with no
// role or tab stop). Each entry's toggle is now a checkbox: Space toggles with
// the click's own last-visible guard, Enter types the label; the row's menu (Shift+F10) renames.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import PlotLegend from "./PlotLegend";
import { preloadContextMenu } from "../overlays/ContextMenuLazy";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import { useInPlaceText } from "../../store/inPlaceText";
import { useApp } from "../../store/useApp";

// The app warms the context-menu body once the menu bar mounts (bundle diet
// slice 26, components/overlays/ContextMenuLazy.tsx). These tests open menus
// and query them synchronously, so warm it the same way first; a cold open is
// covered by components/overlays/onDemandMenus.test.tsx.
beforeAll(() => preloadContextMenu());

const series: PlotSeriesSpec[] = [
  { label: "A", unit: "" },
  { label: "B", unit: "" },
];

beforeEach(() => {
  useApp.setState({ hiddenChannels: [], seriesLabels: {}, seriesOrder: null, legendPos: "ne", legendStatic: false, plotTool: "pointer" });
  useInPlaceText.setState({ spec: null });
});

const legend = () => <PlotLegend series={series} plotted={[0, 1]} hidden={series.map((_, i) => useApp.getState().hiddenChannels.includes(i))} />;

describe("PlotLegend entries by keyboard", () => {
  it("Space toggles a series and the last visible one stays; Enter types its label", async () => {
    const { rerender } = render(legend());
    await act(() => vi.dynamicImportSettled()); // the legend fetches what its keys do when it mounts
    const b = screen.getByRole("checkbox", { name: "B" });
    expect(fireEvent.keyDown(b, { key: " " })).toBe(false); // handled: no page scroll
    expect(useApp.getState().hiddenChannels).toEqual([1]);
    rerender(legend());
    expect(screen.getByRole("checkbox", { name: "B" })).toHaveAttribute("aria-checked", "false");
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "A" }), { key: " " });
    expect(useApp.getState().hiddenChannels).toEqual([1]); // A is the last visible series
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "B" }), { key: " " });
    expect(useApp.getState().hiddenChannels).toEqual([]);
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "A" }), { key: "Enter" });
    expect(useInPlaceText.getState().spec).toMatchObject({ text: "A", label: "Legend label for A" });
    expect(useApp.getState().hiddenChannels).toEqual([]);
  });

  it.each(["pointer", "zoom"] as const)("a row's tooltip lists its keys, Enter's rename among them (%s tool)", (plotTool) => {
    useApp.setState({ plotTool });
    render(legend());
    const row = screen.getByRole("checkbox", { name: "A" }).closest(".it")!;
    expect(row.getAttribute("title")).toContain("keys: Space hides, Enter renames, Ctrl+↑↓ reorders, Shift+arrows move");
  });

  it("other keys pass through, and the context-menu key reaches Rename", async () => {
    render(legend());
    const a = screen.getByRole("checkbox", { name: "A" });
    expect(fireEvent.keyDown(a, { key: "x" })).toBe(true);
    expect(useApp.getState().hiddenChannels).toEqual([]);
    // Shift+F10 / the Menu key fire `contextmenu` at the focused element.
    fireEvent.contextMenu(a);
    fireEvent.click(await screen.findByRole("menuitem", { name: /Rename/ })); // the menu is a lazy chunk
    expect(useInPlaceText.getState().spec).toMatchObject({ text: "A", label: "Legend label for A" }); // the label types in place
  });

  it("is one tab stop: the arrows move between rows and Ctrl+Up reorders", () => {
    render(legend());
    const [a, b] = [screen.getByRole("checkbox", { name: "A" }), screen.getByRole("checkbox", { name: "B" })];
    expect([a.tabIndex, b.tabIndex]).toEqual([0, -1]);
    for (const move of screen.getAllByRole("button", { name: /Move/ })) expect(move.tabIndex).toBe(-1);
    a.focus();
    expect(fireEvent.keyDown(a, { key: "ArrowDown" })).toBe(false); // not the global dataset stepping
    expect(document.activeElement).toBe(b);
    expect([a.tabIndex, b.tabIndex]).toEqual([-1, 0]);
    fireEvent.keyDown(b, { key: "Home" });
    expect(document.activeElement).toBe(a);
    fireEvent.keyDown(b, { key: "ArrowUp", ctrlKey: true });
    expect(useApp.getState().seriesOrder).toEqual([1, 0]);
  });

  it("a static (Origin) legend has no toggles", () => {
    useApp.setState({ legendStatic: true });
    render(legend());
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
