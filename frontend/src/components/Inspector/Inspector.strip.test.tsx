// The Inspector's icon strip reaches every section the open Inspector shows,
// and a strip icon's request hoists and opens that section.

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DATA_SECTION, PLOT_CARDS, SELECTION_SECTION, inspectorSections } from "../../lib/inspectorSections";
import type { DataStruct } from "../../lib/types";
import { INSPECTOR_CARDS_KEY, useInspectorCards } from "../../store/inspectorCards";
import { openPanelOverlay, resetPanelOverlayForTests } from "../../store/panelLayout";
import { usePlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";
import Inspector from "./Inspector";

vi.mock("../../lib/objectEditorMode", () => ({ OBJECT_EDITOR: "panel", objectEditorIsPopup: () => false }));

const data: DataStruct = {
  time: [1, 2, 3],
  values: [[10, 1], [20, 2], [30, 3]],
  labels: ["Moment", "Field"],
  units: ["emu", "Oe"],
  metadata: { sample: "A" },
};

beforeEach(() => {
  localStorage.removeItem(INSPECTOR_CARDS_KEY);
  useInspectorCards.setState({ open: {} });
  resetPanelOverlayForTests();
  usePlotSelection.setState({ sel: null, onCanvas: true });
  useApp.setState({ datasets: [{ id: "d1", name: "sample", data }], activeId: "d1", folders: [], stageTab: "plot", yKeys: [0, 1], showLegend: true });
});

const cardIds = (): string[] => [...document.querySelectorAll("[data-card-id]")].map((n) => n.getAttribute("data-card-id")!);

describe("Inspector strip", () => {
  it("on the Plot tab, every plot card has its own icon and every other card falls under Data", () => {
    render(<Inspector />);
    const ids = new Set(inspectorSections("plot", "plot", false).map((s) => s.id));
    const shown = cardIds();
    expect(shown.length).toBeGreaterThan(8);
    for (const id of shown) {
      if (PLOT_CARDS.has(id) || id === "Channels") expect(ids, `${id} needs a strip icon`).toContain(id);
    }
    expect(ids).toContain(DATA_SECTION);
    expect(ids).toContain(SELECTION_SECTION);
    // The brief's list, by name.
    for (const id of ["Channels", "Plot objects", "Axes", "Titles & labels", "Fit overlays", "Reference lines", "Region shades", "Annotations", "Shapes"]) expect(ids).toContain(id);
  });

  it("the Data entry stands for cards that really exist below the Data heading", () => {
    const { container } = render(<Inspector />);
    const group = container.querySelector(".qzk-inspector-group");
    expect(group?.textContent).toBe("Data");
    const after = [...container.querySelectorAll("[data-card-id]")].filter((n) => group!.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after.length).toBeGreaterThan(0);
    for (const n of after) expect(PLOT_CARDS.has(n.getAttribute("data-card-id")!)).toBe(false);
  });

  it("off the Plot tab the strip lists the data cards, not plot-only cards", () => {
    const ids = inspectorSections("worksheet", "worksheet", false).map((s) => s.id);
    expect(ids).toEqual(["Channels", DATA_SECTION]);
    expect(inspectorSections("empty", "plot", false)).toEqual([]);
  });

  it("a strip request hoists that section to the top and opens it", () => {
    render(<Inspector />);
    expect(cardIds()[0]).not.toBe("Shapes");
    act(() => openPanelOverlay("right", "Shapes"));
    expect(cardIds()[0]).toBe("Shapes");
    expect((document.querySelector('[data-card-id="Shapes"]') as HTMLDetailsElement).open).toBe(true);
  });

  it("the short empty-state line keeps its full sentence as a tooltip", () => {
    render(<Inspector />);
    const hint = document.querySelector(".qzk-sel-hint")!;
    expect(hint.textContent).toBe("Click a curve, axis or legend.");
    expect(hint.getAttribute("title")).toContain("Pointer tool");
  });
});
