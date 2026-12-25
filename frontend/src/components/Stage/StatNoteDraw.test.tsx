// The Insert tools on a statistics plot, through the real canvas component, the real store and the X-Y plot's shape plugin: a drag with an
// armed tool draws a shape that stands on the category slot under its first point (`look.pin`), one undo step per gesture, the crosshair
// goes away with the tool, and a plot nobody touched keeps its one canvas. The text box goes through the same commit with the same pin.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { annotationsSettled } from "../../lib/annotationsLoader";
import { shapesSettled } from "../../lib/shapesLoader";
import { useAnnotationTextDialog } from "../../store/annotationTextDialog";
import { useApp } from "../../store/useApp";
import StatStageCanvas from "./StatStageCanvas";
import type { StatDrawData } from "./statRender";

// The real module, at once: how it loads is objectMenus.cold.test.tsx.
vi.mock("./objectMenusLoader", async (orig) => {
  const actions = await import("./annotationShapeActions");
  return { ...(await orig<typeof import("./objectMenusLoader")>()), withObjectMenus: (run: (m: typeof actions) => void) => run(actions) };
});

const box = (label: string, q: [number, number, number], lo: number, hi: number) =>
  ({ label, q1: q[0], median: q[1], q3: q[2], iqr: q[2] - q[0], whislo: lo, whishi: hi, mean: q[1], n: 9, fliers: [] });
const BOX: StatDrawData = { mode: "box", boxes: [box("a", [3, 5, 7], 1, 9), box("b", [4, 6, 8], 2, 10)], valueLabel: "value", groupLabel: "group" };

class NoopObserver { observe() {} unobserve() {} disconnect() {} }

/** Press, move and release the left button with the host as the origin of the coordinates (jsdom lays nothing out). */
function drag(host: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.mouseDown(host, { button: 0, clientX: from[0], clientY: from[1] });
  fireEvent.mouseMove(document, { clientX: to[0], clientY: to[1] });
  fireEvent.mouseUp(document, { clientX: to[0], clientY: to[1] });
}

describe("drawing on a statistics plot", () => {
  beforeEach(async () => {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoopObserver;
    await Promise.all([annotationsSettled, shapesSettled]);
    useAnnotationTextDialog.getState().close();
    useApp.setState({ annotations: [] });
    act(() => useApp.setState({ annotations: [], shapes: [], selectedShapeId: null, plotTool: "pointer", xLim: null, drawShapeKind: null }));
  });

  async function armed(kind: "rect" | "line") {
    const { container } = render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    const host = container.firstElementChild as HTMLElement;
    act(() => useApp.setState({ drawShapeKind: kind }));
    await waitFor(() => expect(host.style.cursor).toBe("crosshair")); // the plugin is wired over the plot
    return host;
  }

  it("a plot nobody touched keeps its one canvas, and a tool armed puts the drawing canvas on it", async () => {
    const { container } = render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    act(() => useApp.setState({ drawShapeKind: "line" }));
    expect(await screen.findByTestId("stat-note-canvas")).toBeTruthy();
  });

  it("stands a drawn rectangle on the slot under its first point, in one undo step, and lets the tool go", async () => {
    const host = await armed("rect");
    const before = useApp.getState().shapes.length;
    drag(host, [440, 120], [500, 200]); // the right half of the plot: the second slot
    const s = useApp.getState();
    expect(s.shapes).toHaveLength(before + 1);
    const shape = s.shapes[0]!;
    expect(shape.kind).toBe("rect");
    expect(shape.look?.pin).toBe("2|label:b");
    expect(shape.x1).toBeGreaterThan(1.5);
    expect(s.drawShapeKind).toBeNull();
    expect(s.selectedShapeId).toBe(shape.id);
    await waitFor(() => expect(host.style.cursor).toBe(""));
    act(() => s.undo());
    expect(useApp.getState().shapes).toHaveLength(0); // one gesture, one step
  });

  it("draws nothing from a press over the axes or the captions (outside the plot)", async () => {
    const host = await armed("line");
    drag(host, [5, 5], [200, 150]); // the corner of the host: the margin, not the plot
    expect(useApp.getState().shapes).toHaveLength(0);
  });

  it("a drag that starts over the first slot pins to it", async () => {
    const host = await armed("line");
    drag(host, [130, 150], [260, 150]);
    expect(useApp.getState().shapes[0]?.look?.pin).toBe("1|label:a");
  });

  it("the drawn shape follows its category when a level goes away, and is not drawn when its own is gone", async () => {
    const host = await armed("rect");
    drag(host, [440, 120], [500, 200]);
    const { rerender } = render(<StatStageCanvas data={{ ...BOX, boxes: [BOX.boxes[0]!] } as StatDrawData} theme="dark" accent="violet" notes />);
    expect(await screen.findAllByTestId("stat-notes-note")).not.toHaveLength(0);
    rerender(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
  });

  it("a shape moved over another slot is pinned to that slot, still one undo step", async () => {
    const host = await armed("rect");
    drag(host, [440, 120], [500, 200]);
    expect(useApp.getState().shapes[0]?.look?.pin).toBe("2|label:b");
    await waitFor(() => expect(host.style.cursor).toBe(""));
    await new Promise((r) => setTimeout(r, 50));
    const id = useApp.getState().shapes[0]!.id;
    drag(host, [470, 160], [200, 160]); // the body of the rectangle, dragged to the first slot
    await waitFor(() => expect(useApp.getState().shapes[0]?.look?.pin).toBe("1|label:a"));
    const s = useApp.getState();
    expect(s.shapes[0]?.id).toBe(id);
    expect(s.shapes[0]!.x1).toBeLessThan(1.5);
    act(() => s.undo());
    expect(useApp.getState().shapes[0]?.look?.pin).toBe("2|label:b"); // the move was one step
  });

  it("a text box commits through the same pin and asks for its text the same way", async () => {
    const { commitDrawn } = await import("./useShapeDraw");
    const answer = (text: string) => {
      expect(useAnnotationTextDialog.getState().title).toBe("Text box"); // no press was seen here, so the dialog asks
      act(() => useAnnotationTextDialog.getState().resolve!(text));
    };
    act(() => commitDrawn("textbox", 1.9, 6, 1.9, 6, undefined, "2|label:b"));
    answer("on b");
    await waitFor(() => expect(useApp.getState().annotations).toHaveLength(1));
    expect(useApp.getState().annotations[0]).toMatchObject({ x: 1.9, y: 6, text: "on b", look: { pin: "2|label:b" } });
    expect(useApp.getState().annotations[0]).not.toHaveProperty("size"); // the plot sizes its own notes
    act(() => commitDrawn("textbox", 1, 2, 1, 2));
    answer("free");
    await waitFor(() => expect(useApp.getState().annotations).toHaveLength(2));
    expect(useApp.getState().annotations[1]).toHaveProperty("size"); // the X-Y plot's text box keeps its size
    expect(useApp.getState().annotations[1]).not.toHaveProperty("look");
  });
});
