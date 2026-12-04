// The reference-line and shaded-region popups (plan item 56, P76 and P77), through their entries (the Inspector cards' Format…
// buttons and the figure-dialog host): colour, width, dash, opacity, label text, place and side, the shade's opacity; Apply keeps
// the popup open, OK closes, Cancel keeps what was applied, one undo step, an untouched popup writes nothing.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { viewOverrides } from "../../../lib/figureViewOverrides";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import RefLinesCard from "../../Inspector/RefLinesCard";
import RegionShadesCard from "../../Inspector/RegionShadesCard";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const line = () => st().refLines.find((r) => r.id === "r1")!;
const shade = () => st().regionShades.find((r) => r.id === "s1")!;

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    refLines: [{ id: "r1", axis: "y", value: 5 }],
    regionShades: [{ id: "s1", x1: 1, x2: 3, y1: 0, y2: 1, fill: "#336699", fullHeight: true }],
    history: [], future: [],
  });
});

describe("A reference line on the second Y axis", () => {
  it("is added from the card once a series is on the second axis, formatted in the popup, and goes on the wire as y2; one undo step", () => {
    useApp.setState({ y2Keys: null });
    const { unmount } = render(<RefLinesCard />);
    expect(screen.queryByRole("radio", { name: "Second Y axis" })).toBeNull(); // no second axis: no such line to add
    unmount();
    useApp.setState({ y2Keys: [1] });
    render(<><RefLinesCard /><FigureDialogs /></>);
    fireEvent.click(screen.getByRole("radio", { name: "Second Y axis" }));
    fireEvent.change(screen.getByLabelText("New reference line value"), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const added = st().refLines.find((r) => r.axis === "y2")!;
    expect(added).toMatchObject({ axis: "y2", value: 250 });
    expect(viewOverrides(st())!.ref_lines!.find((r) => r.value === 250)).toMatchObject({ axis: "y2" });
    fireEvent.click(screen.getByRole("button", { name: /Format line Y2 = 250/ }));
    expect(screen.getByRole("dialog", { name: "Reference line" })).toBeInTheDocument();
    st().undo();
    expect(st().refLines.some((r) => r.axis === "y2")).toBe(false);
  });
});

describe("Reference line popup", () => {
  it("opens from the card's Format… button, and an untouched popup writes nothing", () => {
    render(<><RefLinesCard /><FigureDialogs /></>);
    fireEvent.click(screen.getByRole("button", { name: /Format line Y = 5/ }));
    expect(screen.getByRole("dialog", { name: "Reference line" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0);
    expect(line()).toEqual({ id: "r1", axis: "y", value: 5 });
  });

  it("colour, width, dash and opacity reach the line and the wire, in ONE undo step", () => {
    useFigureDialog.setState({ open: { kind: "refLine", id: "r1" } });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByLabelText("Line colour, any colour"), { target: { value: "#ff0000" } });
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("Reference line dash"), { target: { value: "solid" } });
    fireEvent.change(screen.getByLabelText("Opacity (%)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(line().look).toEqual({ c: "#ff0000", w: 2.5, ds: "solid", o: 0.5 });
    expect(st().history).toHaveLength(1);
    expect(viewOverrides(st())!.ref_lines![0]).toMatchObject({ color: "#ff0000", width: 2.5, dash_style: "solid", opacity: 0.5 });
    st().undo();
    expect(line()).toEqual({ id: "r1", axis: "y", value: 5 });
  });

  it("a label: text, place and side; the value when the text is empty; the place is disabled with its reason until there is a label", () => {
    useFigureDialog.setState({ open: { kind: "refLine", id: "r1" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Label" }));
    expect(screen.getByLabelText("Label position")).toBeDisabled();
    expect(screen.getByText(/Type a text, or show the value/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Hc" } });
    fireEvent.change(screen.getByLabelText("Label position"), { target: { value: "m" } });
    fireEvent.change(screen.getByLabelText("Label side"), { target: { value: "b" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(line()).toMatchObject({ label: "Hc", look: { lp: "m", la: "b" } });
    expect(viewOverrides(st())!.ref_lines![0]).toMatchObject({ label: "Hc", label_pos: "m", label_side: "b" });
  });

  it("show the value: the wire carries it as the label", () => {
    useFigureDialog.setState({ open: { kind: "refLine", id: "r1" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Label" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show the value" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(line().look).toEqual({ sv: true });
    expect(viewOverrides(st())!.ref_lines![0]).toMatchObject({ label: "5" });
  });

  it("Cancel keeps what Apply wrote", () => {
    useFigureDialog.setState({ open: { kind: "refLine", id: "r1" } });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.change(screen.getByLabelText("Width (pt)"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(line().look).toEqual({ w: 3 });
  });
});

describe("Shaded region popup", () => {
  it("opens from the card, shows today's 25 % and writes the opacity and colour it is given", () => {
    render(<><RegionShadesCard /><FigureDialogs /></>);
    fireEvent.click(screen.getByRole("button", { name: "Format shade 1" }));
    expect(screen.getByRole("dialog", { name: "Shaded region" })).toBeInTheDocument();
    expect(screen.getByLabelText("Opacity (%)")).toHaveValue("25");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0); // an untouched popup writes nothing
    fireEvent.change(screen.getByLabelText("Opacity (%)"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Fill colour, any colour"), { target: { value: "#00ff00" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(shade()).toMatchObject({ opacity: 0.6, fill: "#00ff00" });
    expect(viewOverrides(st())!.region_shades![0]).toMatchObject({ opacity: 0.6, fill: "#00ff00" });
    expect(st().history).toHaveLength(1);
  });
});
