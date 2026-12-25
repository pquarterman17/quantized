// useShapeDraw — the MAIN #27 drag-to-draw-a-shape / place-a-text-box mode
// bridge. Same renderHook/act/fireEvent convention as useAnnotationEdit.test.ts.

import { renderHook, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { askAnnotationText } from "../../store/annotationTextDialog";
import { useApp } from "../../store/useApp";
import { pressEscape } from "../../test/pressEscape";
import { PLOT_TEMPLATES } from "../../lib/plotTemplates";
import { loadObjectMenus } from "./objectMenusLoader";
import { textBoxSizeFor } from "./annotationShapeActions";
import { useShapeDraw } from "./useShapeDraw";

vi.mock("../../store/annotationTextDialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../store/annotationTextDialog")>()),
  askAnnotationText: vi.fn(),
}));

const mockAskAnnotationText = vi.mocked(askAnnotationText);

// A placed text box opens its dialog through the object menus, which load
// on demand (bundle diet slice 30); the app warms them once the text-box tool
// is armed. Load them up front the same way, so the dialog opens on the
// commit's own frame.
beforeAll(async () => {
  await loadObjectMenus();
});

beforeEach(() => {
  vi.clearAllMocks();
  mockAskAnnotationText.mockResolvedValue(null);
  useApp.setState({
    drawShapeKind: null,
    shapes: [],
    annotations: [],
    status: "",
    plotTool: "zoom",
    selectedAnnotationId: null,
    selectedShapeId: null,
  });
});

describe("useShapeDraw — bridge gating", () => {
  it("is null with no draw mode active", () => {
    const { result } = renderHook(() => useShapeDraw());
    expect(result.current.shapeDraw).toBeNull();
  });

  it("is a bridge carrying the current drawShapeKind once a mode is picked", () => {
    useApp.setState({ drawShapeKind: "arrow" });
    const { result } = renderHook(() => useShapeDraw());
    expect(result.current.shapeDraw?.drawKind).toBe("arrow");
  });

  it("sets a status-line hint naming the active mode", () => {
    useApp.setState({ drawShapeKind: "rect" });
    renderHook(() => useShapeDraw());
    expect(useApp.getState().status).toMatch(/rectangle/i);
  });

  // Figures audit #15: "drag to draw an arrow — Esc cancels" stayed in the
  // status bar after the arrow was drawn.
  it("withdraws the hint when the mode ends, but never clobbers a newer status", () => {
    useApp.setState({ drawShapeKind: "arrow" });
    const { rerender } = renderHook(() => useShapeDraw());
    expect(useApp.getState().status).toMatch(/arrow/i);
    act(() => useApp.setState({ drawShapeKind: null }));
    rerender();
    expect(useApp.getState().status).toBe("");

    act(() => useApp.setState({ drawShapeKind: "line" }));
    rerender();
    act(() => useApp.setState({ status: "saved figure", drawShapeKind: null }));
    rerender();
    expect(useApp.getState().status).toBe("saved figure");
  });
});

describe("useShapeDraw — committing a real shape kind", () => {
  it("adds a shape and clears the mode (auto-return to pointer)", () => {
    useApp.setState({ drawShapeKind: "ellipse" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("ellipse", 1, 2, 3, 4));
    expect(useApp.getState().shapes).toEqual([
      expect.objectContaining({ kind: "ellipse", x1: 1, y1: 2, x2: 3, y2: 4 }),
    ]);
    expect(useApp.getState().drawShapeKind).toBeNull();
  });

  it("selects the newly created shape", () => {
    useApp.setState({ drawShapeKind: "line" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("line", 0, 0, 1, 1));
    const created = useApp.getState().shapes[0];
    expect(useApp.getState().selectedShapeId).toBe(created.id);
  });

  it("auto-returns to the pointer tool so the new shape is immediately editable", () => {
    useApp.setState({ drawShapeKind: "line", plotTool: "zoom" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("line", 0, 0, 1, 1));
    expect(useApp.getState().plotTool).toBe("pointer");
  });
});

describe("useShapeDraw — committing a text box (MAIN #27's 'one text system')", () => {
  it("clears the draw mode immediately but defers the annotation until the dialog resolves", () => {
    // mockAskAnnotationText never resolves in this test (no await) — proves
    // the mode-exit / auto-return-to-pointer happens SYNCHRONOUSLY on
    // commit, independent of whether/when the dialog resolves.
    useApp.setState({ drawShapeKind: "textbox", plotTool: "zoom" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 5, 6, 5, 6));
    expect(useApp.getState().drawShapeKind).toBeNull();
    expect(useApp.getState().plotTool).toBe("pointer"); // auto-return
    expect(useApp.getState().shapes).toEqual([]); // never a Shape
    expect(useApp.getState().annotations).toEqual([]); // not created yet — dialog still open
  });

  it("creates an ANNOTATION (not a Shape) with a default frame + text once the dialog resolves", async () => {
    mockAskAnnotationText.mockResolvedValue("Hc2");
    useApp.setState({ drawShapeKind: "textbox" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 5, 6, 5, 6));
    expect(mockAskAnnotationText).toHaveBeenCalledWith("Text box", "");
    await waitFor(() => expect(useApp.getState().annotations).toHaveLength(1));
    const ann = useApp.getState().annotations[0];
    expect(ann).toMatchObject({ x: 5, y: 6, text: "Hc2" });
    expect(ann.frame).toBeDefined();
    expect(ann.dot).toBe(false); // a text box has no anchor dot
    expect(ann.size).toBe(18); // axis-title size (16 px ticks + 2), not the tick-label default
    expect(useApp.getState().shapes).toEqual([]); // never a Shape
    expect(useApp.getState().selectedAnnotationId).toBe(ann.id);
  });

  it("sizes a new text box from the ACTIVE template's axis-title size, as ONE undo step", async () => {
    mockAskAnnotationText.mockResolvedValue("Hc2");
    useApp.setState({ drawShapeKind: "textbox", plotTemplate: "aps", history: [] }); // aps ticks 9 px -> titles 11 px
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 5, 6, 5, 6));
    await waitFor(() => expect(useApp.getState().annotations).toHaveLength(1));
    expect(useApp.getState().annotations[0].size).toBe(11);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.setState({ plotTemplate: "screen" });
  });

  it("textBoxSizeFor is every template's tick px + 2 (the screen's axis-title px)", () => {
    for (const t of PLOT_TEMPLATES) expect(textBoxSizeFor(t.value)).toBe(t.fontSize + 2);
  });

  // BUG 4 REGRESSION (bug-hunt batch): cancelling the "Text box" dialog
  // (askAnnotationText resolving null) used to leave an orphaned BLANK dot
  // annotation behind — the old code called addAnnotation(x1,y1,"")
  // SYNCHRONOUSLY before the dialog even opened, so a cancel left that
  // blank annotation permanently in the store (drawn unconditionally on the
  // plot, listed in AnnotationsCard, and persisted to .dwk). The fix defers
  // addAnnotation until the promise resolves non-null.
  it("BUG 4: creates NO annotation when the dialog is cancelled (askAnnotationText resolves null)", async () => {
    mockAskAnnotationText.mockResolvedValue(null);
    useApp.setState({ drawShapeKind: "textbox" });
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 1, 1, 1, 1));
    // askAnnotationText is called SYNCHRONOUSLY inside onDrawCommit — a bare
    // expect suffices (weak-wait ratchet: never waitFor a mock call).
    expect(mockAskAnnotationText).toHaveBeenCalled();
    // Flush the resolved-null .then() microtask.
    await act(async () => {
      await Promise.resolve();
    });
    expect(useApp.getState().annotations).toEqual([]);
    expect(useApp.getState().shapes).toEqual([]);
    expect(useApp.getState().selectedAnnotationId).toBeNull();
  });

  // B3: the Bug-4 fix's own comment already promised "gate addAnnotation on
  // non-empty text", but the pre-fix code only checked `v == null` — an
  // empty-string or whitespace-only "Done" slipped through and created a
  // framed, empty annotation (a comment/code mismatch, latent since Bug 4
  // landed). Blank text must now be treated exactly like Cancel: same as
  // PlotContextMenu's "Add text here…" (also fixed under B3).
  it("B3: creates NO annotation when the dialog resolves an empty string", async () => {
    mockAskAnnotationText.mockResolvedValue("");
    useApp.setState({ drawShapeKind: "textbox" });
    const historyBefore = useApp.getState().history.length;
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 1, 1, 1, 1));
    // askAnnotationText is called SYNCHRONOUSLY inside onDrawCommit — a bare
    // expect suffices (weak-wait ratchet: never waitFor a mock call).
    expect(mockAskAnnotationText).toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
    });
    expect(useApp.getState().annotations).toEqual([]);
    expect(useApp.getState().selectedAnnotationId).toBeNull();
    expect(useApp.getState().history.length).toBe(historyBefore);
  });

  it("B3: creates NO annotation when the dialog resolves whitespace-only text", async () => {
    mockAskAnnotationText.mockResolvedValue("   ");
    useApp.setState({ drawShapeKind: "textbox" });
    const historyBefore = useApp.getState().history.length;
    const { result } = renderHook(() => useShapeDraw());
    act(() => result.current.shapeDraw?.onDrawCommit?.("textbox", 1, 1, 1, 1));
    // askAnnotationText is called SYNCHRONOUSLY inside onDrawCommit — a bare
    // expect suffices (weak-wait ratchet: never waitFor a mock call).
    expect(mockAskAnnotationText).toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
    });
    expect(useApp.getState().annotations).toEqual([]);
    expect(useApp.getState().selectedAnnotationId).toBeNull();
    expect(useApp.getState().history.length).toBe(historyBefore);
  });
});

describe("useShapeDraw — Escape cancels the mode", () => {
  it("clears drawShapeKind on Escape while a mode is active", async () => {
    useApp.setState({ drawShapeKind: "rect" });
    renderHook(() => useShapeDraw());
    await pressEscape();
    expect(useApp.getState().drawShapeKind).toBeNull();
  });

  it("is a no-op when no mode is active", async () => {
    renderHook(() => useShapeDraw());
    await pressEscape();
    expect(useApp.getState().drawShapeKind).toBeNull();
  });
});

describe("useShapeDraw — the many-point kinds", () => {
  it("says how the drawing ends, and a finished one is ONE shape, ONE undo step, selected, back on the pointer", () => {
    useApp.setState({ drawShapeKind: "polyline", history: [], future: [] });
    const { result } = renderHook(() => useShapeDraw());
    expect(useApp.getState().status).toMatch(/double-click or Enter/);
    act(() => result.current.shapeDraw!.onDrawCommit!("polyline", 1, 2, 6, 4, { pts: [[1, 2], [3, 5], [6, 4]] }));
    const st = useApp.getState();
    expect(st.shapes).toHaveLength(1);
    expect(st.shapes[0]).toMatchObject({ kind: "polyline", x1: 1, y1: 2, x2: 6, y2: 4, pts: [[1, 2], [3, 5], [6, 4]] });
    expect(st.history).toHaveLength(1);
    expect(st.drawShapeKind).toBeNull();
    expect(st.plotTool).toBe("pointer");
    expect(st.selectedShapeId).toBe(st.shapes[0]!.id);
    act(() => st.undo());
    expect(useApp.getState().shapes).toEqual([]);
  });
  it("Escape ends an armed freehand tool without leaving a shape", async () => {
    useApp.setState({ drawShapeKind: "freehand", history: [] });
    renderHook(() => useShapeDraw());
    await pressEscape();
    expect(useApp.getState().drawShapeKind).toBeNull();
    expect(useApp.getState().shapes).toEqual([]);
    expect(useApp.getState().history).toHaveLength(0);
  });
});
