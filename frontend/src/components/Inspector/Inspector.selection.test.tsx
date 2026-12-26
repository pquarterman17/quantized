// UX-A: the Inspector follows the context and the selection — the selected
// object's card comes first, opened; cards that don't apply are not shown;
// an empty project shows a hint; cards the user opens are remembered per
// context; and every selection can be made and cleared from the keyboard.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { INSPECTOR_ORDER } from "../../lib/inspectorSections";
import type { DataStruct } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { INSPECTOR_CARDS_KEY, loadOpenCards, useInspectorCards } from "../../store/inspectorCards";
import { usePlotSelection, type PlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";
import Inspector from "./Inspector";

// The live panel editors (the default); Inspector.popupMode.test.tsx covers "popup".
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
  usePlotSelection.setState({ sel: null, onCanvas: true });
  useFigureDialog.setState({ open: null });
  useApp.setState({
    datasets: [{ id: "d1", name: "sample", data }],
    activeId: "d1",
    folders: [],
    stageTab: "plot",
    yKeys: [0, 1],
    showLegend: true,
    annotations: [{ id: "a1", x: 1, y: 1, text: "peak" }] as never,
    shapes: [],
    selectedAnnotationId: null,
    selectedShapeId: null,
  });
});

const cardTitles = () =>
  [...document.querySelectorAll<HTMLDetailsElement>(".qzk-inspector > details.qz-card, .qzk-inspector > .qz-card-wrap > details.qz-card")].map(
    (d) => d.querySelector(".qz-card-heading")?.textContent,
  );
const card = (title: string) =>
  document.querySelector<HTMLDetailsElement>(`.qzk-inspector details.qz-card[data-card-id="${title}"]`);
const select = (sel: PlotSelection | null) => act(() => usePlotSelection.setState({ sel }));

describe("selection-driven Inspector", () => {
  it("a selected curve opens its style card at that curve, without moving any card", () => {
    render(<Inspector />);
    expect(card("Series style")?.open).toBe(false);
    const order = cardTitles();
    select({ kind: "series", channel: 1 });
    expect(screen.getByRole("region", { name: "Selection" })).toHaveTextContent("Curve: Field");
    expect(cardTitles()).toEqual(order);
    expect(card("Series style")?.open).toBe(true);
    const row = document.getElementById("series-style-1") as HTMLDetailsElement;
    expect(row.open).toBe(true);
    expect((document.getElementById("series-style-0") as HTMLDetailsElement).open).toBe(false);
    // Two clicks from the plot to a new colour: the swatches are already shown.
    fireEvent.click(within(row).getByTitle("Series 4"));
    expect(useApp.getState().seriesStyles[1]?.color).toBe("--series-4");
  });

  it("a new selection scrolls only what is out of view (nearest), never the whole panel to the top", () => {
    const scroll = vi.fn();
    const proto = HTMLElement.prototype as unknown as { scrollIntoView?: unknown };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: HTMLElement, opts?: ScrollIntoViewOptions) {
      scroll(this.id || this.tagName.toLowerCase(), opts?.block);
    };
    try {
      render(<Inspector />);
      const aside = document.querySelector<HTMLElement>(".qzk-inspector")!;
      // jsdom has no layout, so give the panel a writable scroll offset.
      Object.defineProperty(aside, "scrollTop", { value: 300, writable: true });
      select({ kind: "series", channel: 1 });
      expect(aside.scrollTop).toBe(300);
      expect(scroll).toHaveBeenLastCalledWith("series-style-1", "nearest");
      for (const [, block] of scroll.mock.calls) expect(block).toBe("nearest");
    } finally {
      proto.scrollIntoView = before;
    }
  });

  it("a selected axis has one Axes card, first, and offers its full settings", () => {
    render(<Inspector />);
    select({ kind: "axis", axis: "y" });
    expect(cardTitles()[0]).toBe("Axes");
    expect(cardTitles().filter((t) => t === "Axes")).toHaveLength(1);
    expect(card("Axes")?.open).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Format axis…" }));
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "y" });
  });

  it("a selected axis shows THAT axis' scale, limits and title inline", () => {
    useApp.setState({ yScale: "linear", yLim: null, xLim: null, yAxisLabel: "" });
    render(<Inspector />);
    select({ kind: "axis", axis: "y" });
    const section = screen.getByRole("region", { name: "Selection" });
    fireEvent.change(within(section).getByRole("combobox", { name: "Selected Y axis scale" }), { target: { value: "log" } });
    expect(useApp.getState().yScale).toBe("log");
    const min = within(section).getByRole("textbox", { name: "Selected Y axis minimum" });
    fireEvent.change(min, { target: { value: "0.5" } });
    fireEvent.blur(min);
    expect(useApp.getState().yLim).toEqual([0.5, null]);
    expect(useApp.getState().xLim).toBeNull(); // only the selected axis
    const title = within(section).getByRole("textbox", { name: "Selected Y axis title" });
    fireEvent.change(title, { target: { value: "M (emu)" } });
    fireEvent.blur(title);
    expect(useApp.getState().yAxisLabel).toBe("M (emu)");
  });

  it("announces the selection in a polite live region", () => {
    render(<Inspector />);
    select({ kind: "series", channel: 0 });
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Curve: Moment");
  });

  it("a view with no on-plot selection lists no plot objects in the picker", () => {
    usePlotSelection.setState({ onCanvas: false });
    render(<Inspector />);
    const picker = screen.getByRole("combobox", { name: "Select plot object" });
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual(["Nothing selected"]);
  });

  it("a selected legend shows its controls in the Selection section", () => {
    render(<Inspector />);
    select({ kind: "legend" });
    const section = screen.getByRole("region", { name: "Selection" });
    fireEvent.change(within(section).getByRole("combobox", { name: "Legend position" }), { target: { value: "sw" } });
    expect(useApp.getState().legendPos).toBe("sw");
  });

  it("a selected annotation opens the Annotations card where it is and drops a plot selection", () => {
    render(<Inspector />);
    const order = cardTitles();
    select({ kind: "series", channel: 0 });
    act(() => useApp.setState({ selectedAnnotationId: "a1" }));
    expect(usePlotSelection.getState().sel).toBeNull();
    expect(cardTitles()).toEqual(order);
    expect(card("Annotations")?.open).toBe(true);
    expect(screen.getByRole("region", { name: "Selection" })).toHaveTextContent("Annotation “peak”");
  });

  it("the user can collapse the card the selection opened", () => {
    render(<Inspector />);
    select({ kind: "axis", axis: "x" });
    const axes = card("Axes")!;
    act(() => {
      axes.open = false;
      fireEvent(axes, new Event("toggle"));
    });
    expect(card("Axes")?.open).toBe(false);
  });

  it("selects and clears from the keyboard", () => {
    render(<Inspector />);
    const picker = screen.getByRole("combobox", { name: "Select plot object" });
    fireEvent.change(picker, { target: { value: "series:0" } });
    expect(usePlotSelection.getState().sel).toEqual({ kind: "series", channel: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(usePlotSelection.getState().sel).toBeNull();
    expect(screen.getByRole("region", { name: "Selection" })).toHaveTextContent(/Click a curve, axis or legend/);
  });
});

describe("contextual cards", () => {
  it("the documented card order", () => {
    expect(INSPECTOR_ORDER).toEqual([
      "Axes", "2-D map", "Plot objects", "Series style", "Point labels", "Channels", "Titles & labels", "Legend",
      "Fit overlays", "Reference lines", "Region shades", "Annotations", "Shapes",
      "Notes", "Error columns", "Corrections", "Channel statistics", "How this was imported", "Metadata",
      "Origin provenance", "Macro recorder",
    ]);
  });

  it("the Plot tab follows that order, with Axes and Plot objects open and a Data heading", () => {
    render(<Inspector />);
    const titles = cardTitles();
    // This dataset has no import notes and no Origin provenance.
    expect(titles).toEqual(INSPECTOR_ORDER.filter((id) => !["2-D map", "How this was imported", "Origin provenance"].includes(id)));
    expect(titles.filter((t) => card(t!)?.open)).toEqual(["Axes", "Plot objects"]);
    // Each header reports its state to a screen reader, and Legend's controls are in their card only.
    for (const t of titles) expect(card(t!)?.querySelector("summary")).toHaveAttribute("aria-expanded", String(card(t!)!.open));
    expect(within(card("Legend")!).getByRole("combobox", { name: "Legend position" })).toBeInTheDocument();
    expect(within(card("Axes")!).queryByRole("combobox", { name: "Legend position" })).toBeNull();
    const heading = screen.getByRole("heading", { name: "Data" });
    const notes = card("Notes")!;
    const shapes = card("Shapes")!;
    expect(shapes.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(titles.indexOf("Metadata")).toBeGreaterThan(titles.indexOf("Shapes"));
  });

  it("the Worksheet tab lists only the data cards", () => {
    useApp.setState({ stageTab: "worksheet" });
    render(<Inspector />);
    const titles = cardTitles();
    expect(titles).toEqual(expect.arrayContaining(["Notes", "Channels", "Channel statistics", "Metadata"]));
    for (const plotOnly of ["Reference lines", "Region shades", "Shapes", "Series style", "Axes", "Annotations"])
      expect(titles).not.toContain(plotOnly);
    expect(screen.queryByRole("region", { name: "Selection" })).toBeNull();
  });

  it("an empty project shows a hint and no cards", () => {
    useApp.setState({ datasets: [], activeId: null });
    render(<Inspector />);
    expect(screen.getByRole("region", { name: "Nothing to inspect" })).toBeInTheDocument();
    expect(document.querySelectorAll(".qz-card")).toHaveLength(0);
  });

  it("remembers the cards the user opened, per context and across reloads", () => {
    const view = render(<Inspector />);
    const notes = card("Notes")!;
    act(() => {
      notes.open = true;
      fireEvent(notes, new Event("toggle"));
    });
    expect(card("Notes")?.open).toBe(true);
    // Another context keeps its own set.
    act(() => useApp.setState({ stageTab: "worksheet" }));
    expect(card("Notes")?.open).toBe(false);
    act(() => useApp.setState({ stageTab: "plot" }));
    expect(card("Notes")?.open).toBe(true);
    // A reload reads it back.
    view.unmount();
    expect(loadOpenCards()).toEqual({ plot: { Notes: true } });
    useInspectorCards.setState({ open: loadOpenCards() });
    render(<Inspector />);
    expect(card("Notes")?.open).toBe(true);
  });
});
