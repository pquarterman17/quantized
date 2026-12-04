// The note popup (plan item 56, P62 to P65), through its real entry (the figure-dialog host): every field writes the
// note the screen draws and the export reads, Apply keeps it open, OK closes, Cancel keeps what was applied, one undo step.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { viewOverrides } from "../../../lib/figureViewOverrides";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";
import { draftFromNote, notePatch, type NoteDraft } from "./note/noteDraft";

vi.mock("../../../lib/api/figureRenderInfo", () => ({
  fetchFigureFonts: () => Promise.resolve({ families: ["Arial", "DejaVu Sans"], aliases: {} }),
}));

const st = () => useApp.getState();
const note = () => st().annotations.find((a) => a.id === "n1")!;

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    annotations: [{ id: "n1", x: 1, y: 2, text: "peak", dot: false }],
    shapes: [], history: [], future: [], selectedAnnotationId: null,
  });
});

const open = (conv?: Parameters<typeof openFigureDialog>[0] extends infer D ? (D extends { kind: "note"; conv?: infer C } ? C : never) : never) => {
  openFigureDialog({ kind: "note", id: "n1", ...(conv ? { conv } : {}) });
  render(<FigureDialogs />);
};
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));

describe("Note popup", () => {
  it("opens as 'Note' and Apply with nothing edited writes nothing", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Note" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0);
    expect(note()).toEqual({ id: "n1", x: 1, y: 2, text: "peak", dot: false });
  });

  it("size, bold, italic, colour and rotation reach the note and the export wire, in ONE undo step", async () => {
    open();
    fireEvent.change(screen.getByLabelText("Size (pt)"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Note bold" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Note italic" }));
    fireEvent.change(screen.getByLabelText("Text colour, any colour"), { target: { value: "#ff0000" } });
    fireEvent.change(screen.getByLabelText("Rotation (deg)"), { target: { value: "35" } });
    await waitFor(() => expect(screen.getByLabelText("Note font")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Note font"), { target: { value: "Arial" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(note().size).toBe(20); // 15 pt = 20 px
    expect(note().look).toEqual({ b: true, i: true, color: "#ff0000", rot: 35, family: "Arial" });
    expect(st().history).toHaveLength(1);
    const wire = viewOverrides(st())!.annotations![0]!;
    expect(wire).toMatchObject({ size: 15, color: "#ff0000", bold: true, italic: true, rotate: 35, family: "Arial" });
    st().undo();
    expect(note()).toEqual({ id: "n1", x: 1, y: 2, text: "peak", dot: false });
    expect(useFigureDialog.getState().open).toBeNull();
  });

  it("Cancel keeps what Apply wrote and drops the rest", () => {
    open();
    fireEvent.change(screen.getByLabelText("Rotation (deg)"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.change(screen.getByLabelText("Rotation (deg)"), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(note().look).toEqual({ rot: 10 });
  });

  it("the frame: line, then line and fill, with width, padding, colour and opacity", () => {
    open();
    tab("Frame");
    fireEvent.change(screen.getByLabelText("Note frame"), { target: { value: "fill" } });
    fireEvent.change(screen.getByLabelText("Line width (pt)"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Padding (pt)"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Opacity (%)"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Background, any colour"), { target: { value: "#ffee00" } });
    fireEvent.change(screen.getByLabelText("Line colour, any colour"), { target: { value: "#0000ff" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(note().frame).toEqual({ pad: 8, stroke: "#0000ff", fill: "#ffee00", opacity: 0.5 });
    expect(note().look).toEqual({ bw: 2 });
    expect(viewOverrides(st())!.annotations![0]!.frame).toEqual({ pad: 8, stroke: "#0000ff", fill: "#ffee00", opacity: 0.5, width: 2 });
  });

  it("'Line' keeps the plot visible through the box (no fill) and 'None' removes the frame and its width", () => {
    useApp.setState({ annotations: [{ id: "n1", x: 1, y: 2, text: "peak", frame: { opacity: 0.15 }, look: { bw: 3 } }] });
    open();
    tab("Frame");
    expect(screen.getByLabelText("Note frame")).toHaveValue("fill");
    fireEvent.change(screen.getByLabelText("Note frame"), { target: { value: "line" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(note().frame?.fill).toBe("#00000000"); // a clear colour: v0.46.0 would paint "none" as the ink
    fireEvent.change(screen.getByLabelText("Note frame"), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(note().frame).toBeUndefined();
    expect(note().look).toBeUndefined();
  });

  it("the text field edits the text; a blank text is refused", () => {
    open();
    const input = screen.getByRole("textbox", { name: /Text/ });
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent("A note needs text.");
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "Tc = 90 K" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(note().text).toBe("Tc = 90 K");
  });

  it("the pin is disabled with its reason when opened without the plot, and converts in place with it", () => {
    open();
    tab("Position");
    expect(screen.getByLabelText("Note pinned to")).toBeDisabled();
    expect(screen.getByText(/double-click it/)).toBeInTheDocument();
  });

  it("pinned to the page from the plot: x and y become the page fractions", () => {
    open({ toPage: { x: 0.25, y: 0.75 }, toData: { x: 1, y: 2 } });
    tab("Position");
    fireEvent.change(screen.getByLabelText("Note pinned to"), { target: { value: "page" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(note()).toMatchObject({ anchor: "page", x: 0.25, y: 0.75 });
  });
});

describe("noteDraft", () => {
  it("a text box with lines shows its breaks as \\n and writes them back as breaks", () => {
    const a = { id: "n", x: 0, y: 0, text: "a\nb", corner: true as const };
    const d = draftFromNote(a);
    expect(d.text).toBe("a\\nb");
    expect(notePatch(a, { ...d, text: "c\\nd" } as NoteDraft, new Set(["text"]))).toEqual({ text: "c\nd" });
  });
  it("an imported note's own size is shown in its points, and left alone when untouched", () => {
    const a = { id: "n", x: 0, y: 0, text: "t", look: { pt: 18 } };
    expect(draftFromNote(a).sizePt).toBe("18");
    expect(notePatch(a, draftFromNote(a), new Set())).toEqual({});
  });
});
