import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { closeInPlaceText, openInPlaceText, useInPlaceText, type InPlaceSpec } from "../../store/inPlaceText";
import InPlaceTextEditor from "./InPlaceTextEditor";

const open = (over: Partial<InPlaceSpec> = {}) => {
  const onCommit = vi.fn();
  const onMore = vi.fn();
  openInPlaceText({ box: { left: 100, top: 100, width: 80, height: 16 }, text: "Old", label: "Title", onCommit, onMore, ...over });
  render(<InPlaceTextEditor />);
  return { onCommit, onMore, input: screen.getByLabelText("Title") as HTMLInputElement };
};
afterEach(() => closeInPlaceText());

describe("InPlaceTextEditor", () => {
  it("starts with the text selected and commits on Enter, once", () => {
    const { onCommit, input } = open();
    expect(input.value).toBe("Old");
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(3);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("New");
    expect(useInPlaceText.getState().spec).toBeNull();
  });
  // UX-022: the box is gone when a key closes it. Focus must not fall to <body>, where Delete has nothing to act on
  // (a note typed on the graph is selected, and the next Delete is meant for it).
  it.each(["Enter", "Escape", "Tab"])("%s gives the keyboard back to the graph the box stood on", (key) => {
    document.body.insertAdjacentHTML("beforeend", '<div data-work-surface tabindex="-1" id="graph"></div>');
    const graph = document.getElementById("graph")!;
    try {
      graph.focus();
      const { input } = open();
      expect(input).toHaveFocus();
      fireEvent.change(input, { target: { value: "New" } });
      fireEvent.keyDown(input, { key });
      expect(graph).toHaveFocus();
    } finally {
      graph.remove();
    }
  });
  it("Escape cancels and a blur afterwards commits nothing", () => {
    const { onCommit, input } = open();
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
  });
  it("a click away (blur) commits; an unchanged text commits nothing", () => {
    const a = open();
    fireEvent.change(a.input, { target: { value: "X" } });
    fireEvent.blur(a.input);
    expect(a.onCommit).toHaveBeenCalledWith("X");
    closeInPlaceText();
  });
  it("stays in the plot window under `within`, though the box itself hangs outside it", () => {
    // New text typed at a click by the window's right edge: the box stands right of the click, its middle over the next panel.
    const win = document.createElement("div");
    win.className = "qzk-stage";
    win.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 400, right: 300, bottom: 400, x: 0, y: 0, toJSON: () => ({}) });
    document.body.append(win);
    const was = document.elementFromPoint;
    document.elementFromPoint = (x: number) => (x <= 300 ? win : document.body);
    try {
      const { input } = open({ box: { left: 296, top: 100, width: 180, height: 18 }, within: { x: 290, y: 118 }, text: "" });
      const [left, width] = [parseFloat(input.style.left), parseFloat(input.style.width)];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(300);
      const more = screen.getByTestId("inplace-text-more");
      expect(parseFloat(more.style.left)).toBeGreaterThanOrEqual(0);
      expect(parseFloat(more.style.left) + 64).toBeLessThanOrEqual(300);
    } finally {
      document.elementFromPoint = was;
      win.remove();
    }
  });
  it("unchanged text is not a commit", () => {
    const { onCommit, input } = open();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
  });
  it("Shift+Enter breaks a line in a multi-line box and Enter commits", () => {
    const { onCommit } = open({ multiline: true, text: "a" });
    const area = screen.getByLabelText("Title");
    expect(area.tagName).toBe("TEXTAREA");
    expect(fireEvent.keyDown(area, { key: "Enter", shiftKey: true })).toBe(true); // default kept: the browser inserts the break
    fireEvent.change(area, { target: { value: "a\nb" } });
    fireEvent.keyDown(area, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith("a\nb");
  });
  it("More… commits the typed text first, then opens the popup", () => {
    const order: string[] = [];
    const { input, onCommit, onMore } = open({ onCommit: (t) => order.push(`commit ${t}`), onMore: () => order.push("more") });
    void onCommit; void onMore;
    fireEvent.change(input, { target: { value: "Typed" } });
    fireEvent.click(screen.getByTestId("inplace-text-more"));
    expect(order).toEqual(["commit Typed", "more"]);
  });
  it("has no More… button for an object without a popup", () => {
    open({ onMore: undefined });
    expect(screen.queryByTestId("inplace-text-more")).toBeNull();
  });
});
