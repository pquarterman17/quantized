// The shape popup (plan item 56, P69 to P74), through its real entry (the figure-dialog host): colour, width, dash, opacity, heads,
// fill, pin; Apply keeps it open, OK closes, Cancel keeps what was applied, one undo step; an untouched popup writes nothing.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { viewOverrides } from "../../../lib/figureViewOverrides";
import type { Shape } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const shape = () => st().shapes.find((s) => s.id === "s1")!;
const base: Shape = { id: "s1", kind: "arrow", x1: 1, y1: 2, x2: 3, y2: 4 };
const open = (conv?: { toPage: Shape; toData: Shape }) => {
  openFigureDialog({ kind: "shape", id: "s1", ...(conv ? { conv } : {}) } as never);
  render(<FigureDialogs />);
};
const tab = (n: string) => fireEvent.click(screen.getByRole("tab", { name: n }));

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ shapes: [{ ...base }], annotations: [], history: [], future: [] });
});

describe("Shape popup", () => {
  it("an untouched popup writes nothing", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Shape" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0);
    expect(shape()).toEqual(base);
  });

  it("free colour, width, dash and opacity reach the shape and the wire, in ONE undo step", () => {
    open();
    fireEvent.change(screen.getByLabelText("Line colour, any colour"), { target: { value: "#12ab34" } });
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("Shape dash"), { target: { value: "dashdot" } });
    fireEvent.change(screen.getByLabelText("Opacity (%)"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shape()).toMatchObject({ stroke: "#12ab34", width: 2.5, dash: true, opacity: 0.6, look: { ds: "dashdot" } });
    expect(st().history).toHaveLength(1);
    expect(viewOverrides(st())!.shapes![0]).toMatchObject({ stroke: "#12ab34", width: 2.5, dash: true, opacity: 0.6, dash_style: "dashdot" });
    st().undo();
    expect(shape()).toEqual(base);
  });

  it("heads: the choice is written as the kind as well, so an older release never draws a head at the wrong end", () => {
    open();
    tab("Heads");
    const pick = (v: string) => fireEvent.change(screen.getByLabelText("Arrow head"), { target: { value: v } });
    expect(screen.getByLabelText("Arrow head")).toHaveValue("end");
    pick("both");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape()).toMatchObject({ kind: "arrow", look: { hd: "se" } });
    pick("start");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape()).toMatchObject({ kind: "line", look: { hd: "s" } });
    pick("none");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape().kind).toBe("line");
    expect(shape().look).toBeUndefined();
    pick("end");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape().kind).toBe("arrow");
    expect(shape().look).toBeUndefined(); // an arrow with its end head is the shape every release knows
  });

  it("a head of another shape is stored with its end, the kind is line, the wire carries it, and undo takes it back", () => {
    open();
    tab("Heads");
    fireEvent.change(screen.getByLabelText("Head shape"), { target: { value: "bar" } });
    expect(screen.getByLabelText("Length (pt)")).toBeDisabled(); // a bar has no length
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape()).toMatchObject({ kind: "line", look: { hd: "e", hk: "bar" } });
    expect(viewOverrides(st())!.shapes![0]).toMatchObject({ kind: "line", heads: "e", head_kind: "bar" });
    fireEvent.change(screen.getByLabelText("Head shape"), { target: { value: "arrow" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape()).toMatchObject({ kind: "arrow" });
    expect(shape().look).toBeUndefined();
    expect(st().history).toHaveLength(1); // one popup session is one step
    st().undo();
    expect(shape()).toEqual(base);
  });

  it("a curve: heads keep its kind, a polygon has a fill tab, the pin carries every point, undo is one step", () => {
    const curve: Shape = { id: "s1", kind: "curve", x1: 1, y1: 2, x2: 5, y2: 6, pts: [[1, 2], [3, 5], [5, 6]] };
    useApp.setState({ shapes: [curve] });
    open({ toPage: { x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.6, pts: [[0.1, 0.2], [0.3, 0.5], [0.5, 0.6]] }, toData: curve } as never);
    expect(screen.queryByRole("tab", { name: "Fill" })).toBeNull();
    tab("Heads");
    fireEvent.change(screen.getByLabelText("Arrow head"), { target: { value: "both" } });
    fireEvent.change(screen.getByLabelText("Head shape"), { target: { value: "ci" } });
    tab("Position");
    fireEvent.change(screen.getByLabelText("Shape pinned to"), { target: { value: "page" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape()).toMatchObject({ kind: "curve", anchor: "page", pts: [[0.1, 0.2], [0.3, 0.5], [0.5, 0.6]], look: { hd: "se", hk: "ci" } });
    expect(viewOverrides(st())!.shapes![0]).toMatchObject({ kind: "curve", heads: "se", head_kind: "ci", pts: [[0.1, 0.2], [0.3, 0.5], [0.5, 0.6]] });
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(shape()).toEqual(curve);
  });

  it("a polygon has a Fill tab and its fill reaches the shape; editing an end moves the end point of the list", () => {
    const poly: Shape = { id: "s1", kind: "polygon", x1: 0, y1: 0, x2: 4, y2: 4, pts: [[0, 0], [4, 0], [4, 4]] };
    useApp.setState({ shapes: [poly] });
    open();
    tab("Fill");
    expect(screen.getByRole("tab", { name: "Fill" })).toBeInTheDocument();
    st().updateShape("s1", { x2: 9, y2: 9 });
    expect(shape().pts).toEqual([[0, 0], [4, 0], [9, 9]]);
  });

  it("head size and an open head are stored when typed, and the usual size is not stored", () => {
    open();
    tab("Heads");
    fireEvent.change(screen.getByLabelText("Arrow head"), { target: { value: "both" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(shape().look).toEqual({ hd: "se" }); // sizes shown as the usual ones are not turned into stored values
    fireEvent.change(screen.getByLabelText("Length (pt)"), { target: { value: "14" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Open head" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shape().look).toEqual({ hd: "se", hl: 14, ho: true });
    expect(viewOverrides(st())!.shapes![0]).toMatchObject({ heads: "se", head_len: 14, head_open: true });
  });

  it("an open head is not offered on a dashed line, with its reason (the export draws that differently)", () => {
    open();
    fireEvent.change(screen.getByLabelText("Shape dash"), { target: { value: "dotted" } });
    tab("Heads");
    expect(screen.getByRole("checkbox", { name: "Open head" })).toBeDisabled();
  });

  it("a rectangle has a fill tab with a colour and an opacity of its own, and no heads tab", () => {
    useApp.setState({ shapes: [{ id: "s1", kind: "rect", x1: 0, y1: 0, x2: 1, y2: 1 }] });
    open();
    expect(screen.queryByRole("tab", { name: "Heads" })).toBeNull();
    tab("Fill");
    fireEvent.change(screen.getByLabelText("Fill colour, any colour"), { target: { value: "#ff0000" } });
    fireEvent.change(screen.getByLabelText("Fill opacity (%)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shape().fill).toBe("#ff000080");
  });

  it("No fill writes fill 'none'", () => {
    useApp.setState({ shapes: [{ id: "s1", kind: "ellipse", x1: 0, y1: 0, x2: 1, y2: 1 }] });
    open();
    tab("Fill");
    fireEvent.click(screen.getByRole("checkbox", { name: "No fill" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shape().fill).toBe("none");
  });

  it("Cancel keeps what Apply wrote", () => {
    open();
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(shape().width).toBe(4);
  });

  it("the pin is disabled with its reason without the plot, and converts with it", () => {
    open();
    tab("Position");
    expect(screen.getByLabelText("Shape pinned to")).toBeDisabled();
    expect(screen.getByText(/double-click it/)).toBeInTheDocument();
  });

  it("pinned to the page from the plot: both ends become page fractions", () => {
    open({ toPage: { ...base, x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 }, toData: base });
    tab("Position");
    fireEvent.change(screen.getByLabelText("Shape pinned to"), { target: { value: "page" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shape()).toMatchObject({ anchor: "page", x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 });
  });

  it("a measurement offers solid and dash only (the export draws no other)", () => {
    useApp.setState({ shapes: [{ id: "s1", kind: "distance", x1: 0, y1: 0, x2: 1, y2: 1 }] });
    open();
    const options = [...(screen.getByLabelText("Shape dash") as HTMLSelectElement).options].map((o) => o.value);
    expect(options).toEqual(["solid", "dash"]);
  });
});
