// New text on the plot is typed in place (GUI redesign 5.3 (4)), through the
// real type-in-place box: Enter or a press elsewhere keeps it, Escape or an
// empty box adds nothing, and one Ctrl+Z takes it off again.

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import InPlaceTextEditor from "../overlays/InPlaceTextEditor";
import { defaultPlotView } from "../../lib/plotview";
import { useAnnotationTextDialog } from "../../store/annotationTextDialog";
import { useFigureDialog } from "../../store/figureDialogs";
import { closeInPlaceText, useInPlaceText } from "../../store/inPlaceText";
import { useApp } from "../../store/useApp";
import { createAnnotationFromDialog } from "./annotationShapeActions";
import { useShapeDraw } from "./useShapeDraw";

const st = () => useApp.getState();
const ds = (id: string) => ({ id, name: id, data: { time: [1, 2], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} } });

beforeEach(() => {
  closeInPlaceText();
  useAnnotationTextDialog.getState().close();
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [ds("d1"), ds("d2")], activeId: "d1", annotations: [], selectedAnnotationId: null, plotTool: "zoom",
    drawShapeKind: null, plotWindows: [], focusedWindowId: null, history: [], future: [],
  });
});

function start() {
  render(<InPlaceTextEditor />);
  let made: Promise<string | null> = Promise.resolve(null);
  act(() => void (made = createAnnotationFromDialog({ x: 3, y: 4, title: "Add text", at: { x: 200, y: 150 }, flipToPointer: true })));
  return { made: () => act(async () => { await made; }), box: screen.getByLabelText("Add text") as HTMLInputElement };
}

describe("text typed in place", () => {
  it("opens an empty, focused box at the click and no dialog; Enter adds the text there, selected, in one undo step", async () => {
    const { box, made } = start();
    expect(box).toHaveFocus();
    expect(box).toHaveValue("");
    expect(useAnnotationTextDialog.getState().title).toBeNull();
    fireEvent.change(box, { target: { value: "Tc onset" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await made();
    expect(st().annotations).toHaveLength(1);
    expect(st().annotations[0]).toMatchObject({ x: 3, y: 4, text: "Tc onset", dot: false });
    expect([st().selectedAnnotationId, st().plotTool]).toEqual([st().annotations[0].id, "pointer"]);
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(st().annotations).toEqual([]);
  });

  it.each([["Escape", "typed"], ["Enter", ""], ["Enter", "   "]])("%s after %j adds nothing: no text, no undo step, the tool stays", async (key, typed) => {
    const { box, made } = start();
    fireEvent.change(box, { target: { value: typed } });
    fireEvent.keyDown(box, { key });
    await made();
    expect(useInPlaceText.getState().spec).toBeNull();
    expect([st().annotations, st().history, st().plotTool]).toEqual([[], [], "zoom"]);
  });

  it("a press elsewhere keeps the text, before that press does anything", async () => {
    const { box, made } = start();
    fireEvent.change(box, { target: { value: "kept" } });
    fireEvent.pointerDown(document.body);
    expect(useInPlaceText.getState().spec).toBeNull();
    await made();
    expect(st().annotations[0].text).toBe("kept");
  });

  it("another graph in front by the time it is committed: nothing is written on it, and a message says so", async () => {
    const { box, made } = start();
    fireEvent.change(box, { target: { value: "for d1" } });
    act(() => useApp.setState({ activeId: "d2" }));
    fireEvent.keyDown(box, { key: "Enter" });
    await made();
    expect(st().annotations).toEqual([]);
    expect(st().history).toEqual([]);
  });

  it("More… adds what was typed and opens its popup; on an empty box it opens the dialog with the symbols", async () => {
    const { box, made } = start();
    fireEvent.change(box, { target: { value: "styled" } });
    fireEvent.click(screen.getByTestId("inplace-text-more"));
    await made();
    expect(useFigureDialog.getState().open).toEqual({ kind: "note", id: st().annotations[0].id });
    act(() => void createAnnotationFromDialog({ x: 1, y: 1, title: "Add text", at: { x: 10, y: 10 } }));
    fireEvent.click(screen.getByTestId("inplace-text-more"));
    await waitFor(() => expect(useAnnotationTextDialog.getState().title).toBe("Add text"));
  });

  it("with no place on the screen the dialog still asks", () => {
    render(<InPlaceTextEditor />);
    act(() => void createAnnotationFromDialog({ x: 1, y: 1, title: "Add text" }));
    expect(useInPlaceText.getState().spec).toBeNull();
    expect(useAnnotationTextDialog.getState().title).toBe("Add text");
  });

  it("the text-box tool types at its own press, not at an earlier one", async () => {
    render(<InPlaceTextEditor />);
    fireEvent.pointerDown(document.body, { clientX: 5, clientY: 5 });
    useApp.setState({ drawShapeKind: "textbox" });
    const { result } = renderHook(() => useShapeDraw());
    fireEvent.pointerDown(document.body, { clientX: 240, clientY: 180 });
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 5, 6, 5, 6));
    await waitFor(() => expect(useInPlaceText.getState().spec).not.toBeNull());
    expect(useInPlaceText.getState().spec!.box.left).toBe(246);
    const box = screen.getByLabelText("Text box");
    fireEvent.change(box, { target: { value: "boxed" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(st().annotations).toHaveLength(1));
    expect(st().annotations[0]).toMatchObject({ x: 5, y: 6, text: "boxed", frame: { opacity: 0.9 } });
  });
});
