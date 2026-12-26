// PlotWindowFrame owns geometry drag/resize (through the real store actions),
// close, and the "any pointerdown on an unfocused frame focuses it" contract
// (item 3/4). Drag/resize previews are rAF-throttled DOM writes; Zustand is
// updated exactly once, at gesture end. jsdom's requestAnimationFrame never
// fires by itself, so the default stub invokes its callback synchronously.

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { DATASET_DND } from "../Library/dnd";
import PlotWindowFrame from "./PlotWindowFrame";
import { preloadContextMenu } from "../overlays/ContextMenuLazy";
import { drawn } from "../../test/icons.testkit";
import { CLOSE } from "../../lib/glyphPaths";

// The app warms the context-menu body once the menu bar mounts (bundle diet
// slice 26, components/overlays/ContextMenuLazy.tsx). These tests open menus
// and query them synchronously, so warm it the same way first; a cold open is
// covered by components/overlays/onDemandMenus.test.tsx.
beforeAll(() => preloadContextMenu());

const win = (over: Partial<PlotWindow> = {}): PlotWindow => ({
  id: "w1",
  kind: "plot",
  title: "",
  datasetId: null,
  geometry: { x: 100, y: 80, w: 480, h: 360 },
  z: 0,
  winState: "normal",
  view: defaultPlotView(),
  bg: "theme",
  linkGroup: null,
  pinned: false,
  ...over,
});

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  useApp.setState({ plotWindows: [win({ id: "w1" }), win({ id: "w2" })], focusedWindowId: "w1" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useApp.setState({ plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" });
});

const geomOf = (id: string) => useApp.getState().plotWindows.find((w) => w.id === id)!.geometry;

describe("PlotWindowFrame", () => {
  it("dragging the title bar moves the window (rAF-flushed into the store)", async () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });
    fireEvent.pointerUp(window, { clientX: 140, clientY: 130 });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 140, y: 110, w: 480, h: 360 }));
  });

  it("dragging the resize grip resizes the window, clamped to a minimum size", async () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const grip = container.querySelector('[data-resize-edge="se"]')!;
    fireEvent.pointerDown(grip, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 40 });
    fireEvent.pointerUp(window, { clientX: 60, clientY: 40 });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 540, h: 400 }));

    // A big negative drag previews at the minimum size without touching the
    // store, then commits exactly that preview at gesture end.
    // (win's geometry PROP is a fixed snapshot from this test's one render, so
    // this second gesture's origin is still the pre-drag 480×360 — the store
    // itself already holds 540×400 from the first gesture above.)
    fireEvent.pointerDown(grip, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: -10000, clientY: -10000 });
    expect(container.querySelector<HTMLElement>(".qzk-plotwin")!.style.width).toBe("240px");
    expect(geomOf("w1").w).toBe(540);
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toMatchObject({ w: 240, h: 160 });
  });

  it("previews many pointer moves without rewriting global state", () => {
    useApp.getState().raiseWindow("w1"); // in front already, so the press raises nothing
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>heavy plot</div>
      </PlotWindowFrame>,
    );
    const beforeWindows = useApp.getState().plotWindows;
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    for (let i = 1; i <= 25; i++) {
      fireEvent.pointerMove(window, { clientX: 100 + i, clientY: 100 + i });
    }
    const frame = container.querySelector<HTMLElement>(".qzk-plotwin")!;
    expect(frame.style.left).toBe("125px");
    expect(frame.style.top).toBe("105px");
    expect(useApp.getState().plotWindows).toBe(beforeWindows);

    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toMatchObject({ x: 125, y: 105 });
    expect(useApp.getState().history.at(-1)?.label).toBe("move window");
  });

  it.each(["n", "w", "nw"])("keeps the title reachable on a %s resize and commits atomically", (edge) => {
    useApp.getState().raiseWindow("w1"); // already the front window, so the press itself changes nothing
    const { container } = render(<PlotWindowFrame win={win()} focused datasetName="ds1"><div /></PlotWindowFrame>);
    const changes: unknown[] = [];
    const unsubscribe = useApp.subscribe((state, prev) => {
      if (state.plotWindows !== prev.plotWindows) changes.push(state.plotWindows[0].geometry);
    });
    fireEvent.pointerDown(container.querySelector(`[data-resize-edge="${edge}"]`)!, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: -500, clientY: -500, altKey: true });
    fireEvent.pointerUp(window);
    unsubscribe();
    const g = geomOf("w1");
    expect(g.x).toBe(edge.includes("w") ? 0 : 100);
    expect(g.y).toBe(edge.includes("n") ? 0 : 80);
    expect(g.x + g.w).toBe(580);
    expect(g.y + g.h).toBe(440);
    expect(changes).toHaveLength(1);
  });

  it("caps a southeast resize at the canvas edges", () => {
    const { container } = render(<PlotWindowFrame win={win()} focused datasetName="ds1" bounds={{ width: 800, height: 600 }}><div /></PlotWindowFrame>);
    fireEvent.pointerDown(container.querySelector('[data-resize-edge="se"]')!, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 2000, clientY: 2000, altKey: true });
    fireEvent.pointerUp(window);
    const g = geomOf("w1");
    expect(g.x + g.w).toBe(800);
    expect(g.y + g.h).toBe(600);
  });

  it("retains the opposite corner if bounds shrink before northwest release", () => {
    const props = { win: win(), focused: true, datasetName: "ds1" };
    const { container, rerender } = render(<PlotWindowFrame {...props} bounds={{ width: 900, height: 700 }}><div /></PlotWindowFrame>);
    fireEvent.pointerDown(container.querySelector('[data-resize-edge="nw"]')!, { button: 0, clientX: 100, clientY: 80 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 110, altKey: true });
    rerender(<PlotWindowFrame {...props} bounds={{ width: 180, height: 120 }}><div /></PlotWindowFrame>);
    fireEvent.pointerUp(window);
    const g = geomOf("w1");
    expect(g.x).toBe(100);
    expect(g.y).toBe(85);
    expect(g.x + g.w).toBe(580);
    expect(g.y + g.h).toBe(440);
  });

  it("continues a gesture across a canvas resize and clears its transient state", () => {
    const props = { win: win(), focused: true, datasetName: "ds1" };
    const { container, rerender } = render(<PlotWindowFrame {...props} bounds={{ width: 900, height: 700 }}><div /></PlotWindowFrame>);
    fireEvent.pointerDown(container.querySelector(".qzk-plotwin-titlebar")!, { button: 0, clientX: 100, clientY: 80 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 110, altKey: true });
    rerender(<PlotWindowFrame {...props} bounds={{ width: 800, height: 600 }}><div /></PlotWindowFrame>);
    fireEvent.pointerMove(window, { clientX: 170, clientY: 150, altKey: true });
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toMatchObject({ x: 170, y: 150 });
    expect(container.querySelector("[data-gesturing]")).toBeNull();
  });

  it("preserves gesture suppression when focus rewrites the frame class", () => {
    const props = { win: win({ id: "w2" }), datasetName: "ds1" };
    const { container, rerender } = render(<PlotWindowFrame {...props} focused={false}><div /></PlotWindowFrame>);
    fireEvent.pointerDown(container.querySelector(".qzk-plotwin-titlebar")!, { button: 0, clientX: 0, clientY: 0 });
    rerender(<PlotWindowFrame {...props} focused><div /></PlotWindowFrame>);
    expect(container.querySelector(".qzk-plotwin")).toHaveAttribute("data-gesturing");
    fireEvent.pointerUp(window);
    expect(container.querySelector(".qzk-plotwin")).not.toHaveAttribute("data-gesturing");
  });

  it("reclamps on release if the canvas shrinks without another pointer move", () => {
    const props = { win: win(), focused: true, datasetName: "ds1" };
    const { container, rerender } = render(<PlotWindowFrame {...props} bounds={{ width: 900, height: 700 }}><div /></PlotWindowFrame>);
    fireEvent.pointerDown(container.querySelector(".qzk-plotwin-titlebar")!, { button: 0 });
    rerender(<PlotWindowFrame {...props} bounds={{ width: 150, height: 100 }}><div /></PlotWindowFrame>);
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toMatchObject({ x: 70, y: 65 });
    expect(container.querySelector<HTMLElement>(".qzk-plotwin")!.style.left).toBe("70px");
  });

  it("reverts an unmounted gesture and ignores queued paints and pointer release", () => {
    let queued: FrameRequestCallback | undefined;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { queued = cb; return 2; });
    const { container, unmount } = render(<PlotWindowFrame win={win()} focused datasetName="ds1"><div /></PlotWindowFrame>);
    const frame = container.querySelector<HTMLElement>(".qzk-plotwin")!;
    fireEvent.pointerDown(container.querySelector(".qzk-plotwin-titlebar")!, { button: 0, clientX: 100, clientY: 80 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 180 });
    unmount();
    act(() => queued?.(0));
    fireEvent.pointerUp(window);
    expect(frame).not.toHaveAttribute("data-gesturing");
    expect(frame.style.left).toBe("100px");
    expect(geomOf("w1")).toMatchObject({ x: 100, y: 80 });
  });

  it("commits the final move when pointerup beats the queued animation frame", () => {
    let queued: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      queued = cb;
      return 17;
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });
    expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 480, h: 360 });
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toEqual({ x: 140, y: 110, w: 480, h: 360 });
    act(() => queued?.(0));
    expect(geomOf("w1")).toEqual({ x: 140, y: 110, w: 480, h: 360 });
  });

  it("commits the final resize when pointerup beats the queued animation frame", () => {
    let queued: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      queued = cb;
      return 19;
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const grip = container.querySelector('[data-resize-edge="se"]')!;
    fireEvent.pointerDown(grip, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 40 });
    expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 480, h: 360 });
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 540, h: 400 });
    act(() => queued?.(0));
    expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 540, h: 400 });
  });

  it.each(["pointercancel", "blur"])("%s ends a gesture and later movement is ignored", (event) => {
    let queued: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      queued = cb;
      return 18;
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 120 });
    fireEvent(window, new Event(event));
    const finished = geomOf("w1");
    fireEvent.pointerMove(window, { clientX: 300, clientY: 300 });
    act(() => queued?.(0));
    expect(geomOf("w1")).toEqual(finished);
  });

  it("a click without movement creates no undo entry", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = useApp.getState().history.length;
    fireEvent.pointerDown(container.querySelector(".qzk-plotwin-titlebar")!, {
      clientX: 100,
      clientY: 100,
      button: 0,
    });
    fireEvent.pointerUp(window);
    expect(useApp.getState().history).toHaveLength(before);
  });

  it("no resize grip renders for a maximized window", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1", winState: "maximized" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(container.querySelector(".qzk-plotwin-resize")).toBeNull();
  });

  // Figures audit #15: a maximized frame dropped its z, so every normal
  // sibling painted over it — Maximize "did not stick", and double-clicking a
  // title bar seemed to make that window vanish.
  it("a maximized frame keeps its stacking order above its siblings", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1", winState: "maximized", z: 7 })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect((container.querySelector(".qzk-plotwin") as HTMLElement).style.zIndex).toBe("7");
  });

  it("the close button closes the window via the store", async () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w2" })} focused={false} datasetName={undefined}>
        <div>content</div>
      </PlotWindowFrame>,
    );
    // UX11-C N8: the same mark as a tool window, with a tooltip and an accessible name.
    const close = getByLabelText("Close window");
    expect(close).toHaveAttribute("title", "Close window");
    expect(close).toHaveClass("qzk-win-close");
    expect(drawn(close)).toBe(CLOSE);
    fireEvent.click(close);
    await waitFor(() => expect(useApp.getState().plotWindows.map((w) => w.id)).toEqual(["w1"]));
  });

  it("the ◐ background button cycles this window's bg (theme -> light -> dark) via the store (item 18)", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1", bg: "theme" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const button = getByLabelText("Cycle window background");
    fireEvent.click(button);
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.bg).toBe("light");
  });

  it("the ⧟ link button cycles this window's link group (off -> 1 -> 2 -> 3 -> off) via the store (item 13)", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.click(getByLabelText("Cycle window link group"));
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.linkGroup).toBe(1);
    // Other windows are untouched — linking is strictly per-window opt-in.
    expect(useApp.getState().plotWindows.find((w) => w.id === "w2")?.linkGroup).toBeNull();
  });

  it("the link button shows the current group digit while linked (and no digit when off)", () => {
    const unlinked = render(
      <PlotWindowFrame win={win({ id: "w1", linkGroup: null })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(unlinked.container.querySelector(".qzk-plotwin-link-n")).toBeNull();
    expect(unlinked.container.querySelector(".qzk-plotwin-link.linked")).toBeNull();
    unlinked.unmount();

    const linked = render(
      <PlotWindowFrame win={win({ id: "w1", linkGroup: 2 })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(linked.container.querySelector(".qzk-plotwin-link-n")?.textContent).toBe("2");
    expect(linked.container.querySelector(".qzk-plotwin-link.linked")).not.toBeNull();
  });

  it("clicking the link button does not also start a title-bar drag", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = geomOf("w1");
    fireEvent.pointerDown(getByLabelText("Cycle window link group"), { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50 });
    expect(geomOf("w1")).toEqual(before);
  });

  it("clicking the background button does not also start a title-bar drag", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1", bg: "theme" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = geomOf("w1");
    fireEvent.pointerDown(getByLabelText("Cycle window background"), { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50 });
    expect(geomOf("w1")).toEqual(before);
  });

  it("any pointerdown on an UNFOCUSED frame focuses it first (capture phase)", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w2" })} focused={false} datasetName={undefined}>
        <div className="probe">content</div>
      </PlotWindowFrame>,
    );
    fireEvent.pointerDown(container.querySelector(".probe")!, { clientX: 5, clientY: 5, button: 0 });
    expect(useApp.getState().focusedWindowId).toBe("w2");
  });

  // Batch 33: focusing swaps the window's content, which unmounted a
  // background inset mid-gesture, so a drag on it was silently lost. The
  // inset edits its own window in place (Stage/InsetPlot.tsx) and focuses it
  // once the gesture is done.
  it("a pointerdown on a background window's magnifier inset leaves focus to the inset", () => {
    const before = useApp.getState().focusedWindowId;
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w2" })} focused={false} datasetName={undefined}>
        <div data-inset-box=""><span className="probe">inset</span></div>
      </PlotWindowFrame>,
    );
    fireEvent.pointerDown(container.querySelector(".probe")!, { clientX: 5, clientY: 5, button: 0 });
    expect(useApp.getState().focusedWindowId).toBe(before);
  });

  it("a pointerdown on a FOCUSED frame that is already in front is a no-op (no redundant focus or raise)", () => {
    useApp.getState().raiseWindow("w1");
    render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = useApp.getState().plotWindows;
    fireEvent.pointerDown(document.querySelector(".qzk-plotwin-body")!, { clientX: 5, clientY: 5 });
    expect(useApp.getState().plotWindows).toBe(before); // no state churn
  });

  it("a pointerdown on a FOCUSED frame under a window raised after it brings it back to the front", () => {
    useApp.getState().raiseWindow("w2"); // a map or worksheet raised over the focused plot
    render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.pointerDown(document.querySelector(".qzk-plotwin-body")!, { clientX: 5, clientY: 5 });
    const z = (id: string) => useApp.getState().plotWindows.find((w) => w.id === id)!.z;
    expect(z("w1")).toBeGreaterThan(z("w2"));
  });

  it("reflows a stranded position back on-canvas when `bounds` shrinks", () => {
    const stranded = win({ id: "w1", geometry: { x: 900, y: 900, w: 480, h: 360 } });
    useApp.setState({ plotWindows: [stranded, win({ id: "w2" })], focusedWindowId: "w1" });
    render(
      <PlotWindowFrame win={stranded} focused bounds={{ width: 300, height: 200 }} datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const g = geomOf("w1");
    expect(g.x).toBeLessThanOrEqual(300);
    expect(g.y).toBeLessThanOrEqual(200);
  });

  it("double-clicking the title BAR toggles maximize/restore (item 8 — Origin habit)", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1", winState: "normal" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.doubleClick(titlebar);
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.winState).toBe("maximized");
    fireEvent.doubleClick(titlebar);
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.winState).toBe("normal");
  });

  it("offers an explicit maximize/restore button for users who do not know the double-click gesture", () => {
    const { getByRole, rerender } = render(
      <PlotWindowFrame win={win({ id: "w1", winState: "normal" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.click(getByRole("button", { name: "Maximize window" }));
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.winState).toBe("maximized");

    rerender(
      <PlotWindowFrame win={win({ id: "w1", winState: "maximized" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.click(getByRole("button", { name: "Restore window" }));
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.winState).toBe("normal");
  });

  it("double-clicking the title TEXT renames inline instead of toggling maximize (item 10)", () => {
    useApp.setState({ plotWindows: [win({ id: "w1", title: "Old Name" }), win({ id: "w2" })], focusedWindowId: "w1" });
    const { container, getByDisplayValue } = render(
      <PlotWindowFrame win={win({ id: "w1", title: "Old Name" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.doubleClick(container.querySelector(".qzk-plotwin-title")!);
    // Maximize must NOT have fired — the title-text handler stops propagation.
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.winState).toBe("normal");
    const input = getByDisplayValue("Old Name");
    fireEvent.change(input, { target: { value: "New Name" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.title).toBe("New Name");
    expect(container.querySelector(".qzk-plotwin-rename")).toBeNull(); // editor closed
  });

  it("Escape cancels a rename in progress without committing", () => {
    useApp.setState({ plotWindows: [win({ id: "w1", title: "Old Name" }), win({ id: "w2" })], focusedWindowId: "w1" });
    const { container, getByDisplayValue } = render(
      <PlotWindowFrame win={win({ id: "w1", title: "Old Name" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.doubleClick(container.querySelector(".qzk-plotwin-title")!);
    const input = getByDisplayValue("Old Name");
    fireEvent.change(input, { target: { value: "Discarded" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.title).toBe("Old Name");
  });

  it("renders the item-10 rows/channel-count badge (points first, matching the Library rows and StatusBar) when `datasetMeta` is given", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1" datasetMeta={{ channels: 3, rows: 120 }}>
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(container.querySelector(".qzk-plotwin-meta")?.textContent).toBe("120 pts · 3 ch");
  });

  // ── Item 12: edge/sibling snapping while dragging ─────────────────────────
  // The sibling w2 sits at the top-right so its edges (x 640/740, y 20/60)
  // never interfere with the canvas-edge cases below.
  const renderSnapFrame = () => {
    useApp.setState({
      plotWindows: [win({ id: "w1" }), win({ id: "w2", geometry: { x: 640, y: 20, w: 100, h: 40 } })],
      focusedWindowId: "w1",
    });
    return render(
      <PlotWindowFrame win={win({ id: "w1" })} focused bounds={{ width: 800, height: 600 }} datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
  };

  it("a drag ending near a canvas edge snaps exactly onto it (item 12)", async () => {
    const { container } = renderSnapFrame();
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    // Raw position would be x=7 — inside the 8px zone around the left edge.
    fireEvent.pointerMove(window, { clientX: 7, clientY: 150 });
    fireEvent.pointerUp(window, { clientX: 7, clientY: 150 });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 0, y: 130, w: 480, h: 360 }));
  });

  it("holding Alt during the drag disables snapping (item 12)", async () => {
    const { container } = renderSnapFrame();
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 7, clientY: 150, altKey: true });
    fireEvent.pointerUp(window, { clientX: 7, clientY: 150, altKey: true });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 7, y: 130, w: 480, h: 360 }));
  });

  it("a drag snaps the right edge to abut a sibling's left edge (item 12)", async () => {
    const { container } = renderSnapFrame();
    const titlebar = container.querySelector(".qzk-plotwin-titlebar")!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, button: 0 });
    // Raw right edge would be 163+480 = 643 — 3px from w2's left edge (640).
    fireEvent.pointerMove(window, { clientX: 163, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 163, clientY: 100 });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 160, y: 80, w: 480, h: 360 }));
  });

  it("a resize snaps the moving right edge onto the canvas edge (item 12)", async () => {
    const { container } = renderSnapFrame();
    const grip = container.querySelector('[data-resize-edge="se"]')!;
    fireEvent.pointerDown(grip, { clientX: 0, clientY: 0, button: 0 });
    // Raw size would be 695×400: right edge 795 → snaps to 800 (w 700);
    // bottom edge 480 is far from every line, so h stays 400 — the axes
    // snap independently.
    fireEvent.pointerMove(window, { clientX: 215, clientY: 40 });
    fireEvent.pointerUp(window, { clientX: 215, clientY: 40 });
    await waitFor(() => expect(geomOf("w1")).toEqual({ x: 100, y: 80, w: 700, h: 400 }));
  });

  it("resizes from the north-west corner while anchoring the opposite edges", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const grip = container.querySelector('[data-resize-edge="nw"]')!;
    fireEvent.pointerDown(grip, { clientX: 100, clientY: 80, button: 0 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 110, altKey: true });
    const frame = container.querySelector<HTMLElement>(".qzk-plotwin")!;
    expect({ left: frame.style.left, top: frame.style.top, width: frame.style.width, height: frame.style.height })
      .toEqual({ left: "140px", top: "110px", width: "440px", height: "330px" });
    fireEvent.pointerUp(window);
    expect(geomOf("w1")).toEqual({ x: 140, y: 110, w: 440, h: 330 });
  });

  it("offers native-style resize targets on every edge and corner", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="ds1">
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(Array.from(container.querySelectorAll("[data-resize-edge]"), (node) => node.getAttribute("data-resize-edge")))
      .toEqual(["n", "e", "s", "w", "ne", "nw", "se", "sw"]);
  });
});

// ── Item 14: drop-a-Library-row-to-rebind + the per-window pin toggle ──────
// jsdom has no real DnD — hand-built events with a stub dataTransfer, the
// FolderRow.test.tsx / DatasetRow.test.tsx harness this borrows.

function datasetTransfer(id: string) {
  return {
    types: [DATASET_DND],
    getData: (t: string) => (t === DATASET_DND ? id : ""),
    setData: () => {},
  };
}

function fireDrag(el: Element, type: "dragover" | "dragleave" | "drop", dataTransfer: unknown) {
  const evt = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(evt, "dataTransfer", { value: dataTransfer, configurable: true });
  fireEvent(el, evt);
}

describe("PlotWindowFrame — item 14 (drop-to-rebind + pin toggle)", () => {
  const data = { time: [1], values: [[1]], labels: ["m"], units: [""], metadata: {} };

  beforeEach(() => {
    useApp.setState({
      datasets: [
        { id: "d1", name: "a", data },
        { id: "d2", name: "b", data },
      ],
    });
  });

  it("highlights the frame while a dataset drag hovers it, and clears on dragleave", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w2" })} focused={false} datasetName={undefined}>
        <div>content</div>
      </PlotWindowFrame>,
    );
    const frame = container.querySelector(".qzk-plotwin")!;
    fireDrag(frame, "dragover", datasetTransfer("d2"));
    expect(frame).toHaveClass("dropping");
    fireDrag(frame, "dragleave", datasetTransfer("d2"));
    expect(frame).not.toHaveClass("dropping");
  });

  it("a SNAPSHOT frame never advertises a rebind: no dragover highlight, drop falls through", () => {
    // rebindWindow no-ops on snapshots ("frozen means frozen") — so the frame
    // must not light up or swallow the drop; without preventDefault the drop
    // falls through to the canvas beneath, which opens a NEW window instead.
    useApp.setState({
      plotWindows: [win({ id: "w1" }), win({ id: "s1", kind: "snapshot", datasetId: null })],
      focusedWindowId: "w1",
    });
    const { container } = render(
      <PlotWindowFrame
        win={win({ id: "s1", kind: "snapshot", datasetId: null })}
        focused={false}
        datasetName={undefined}
      >
        <div>content</div>
      </PlotWindowFrame>,
    );
    const frame = container.querySelector(".qzk-plotwin")!;
    fireDrag(frame, "dragover", datasetTransfer("d2"));
    expect(frame).not.toHaveClass("dropping");
    fireDrag(frame, "drop", datasetTransfer("d2"));
    expect(useApp.getState().plotWindows.find((w) => w.id === "s1")?.datasetId).toBeNull();
  });

  it("ignores an unrelated drag type (no highlight, no rebind)", () => {
    useApp.setState({
      plotWindows: [win({ id: "w1" }), win({ id: "w2", datasetId: "d1" })],
      focusedWindowId: "w1",
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w2", datasetId: "d1" })} focused={false} datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const frame = container.querySelector(".qzk-plotwin")!;
    const foreign = { types: ["Files"], getData: () => "", setData: () => {} };
    fireDrag(frame, "dragover", foreign);
    expect(frame).not.toHaveClass("dropping");
    fireDrag(frame, "drop", foreign);
    expect(useApp.getState().plotWindows.find((w) => w.id === "w2")?.datasetId).toBe("d1");
  });

  it("a drop rebinds THIS window via the store (background target — focus untouched)", () => {
    useApp.setState({
      plotWindows: [win({ id: "w1" }), win({ id: "w2", datasetId: "d1" })],
      focusedWindowId: "w1",
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w2", datasetId: "d1" })} focused={false} datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireDrag(container.querySelector(".qzk-plotwin")!, "drop", datasetTransfer("d2"));
    const s = useApp.getState();
    expect(s.plotWindows.find((w) => w.id === "w2")?.datasetId).toBe("d2");
    expect(s.focusedWindowId).toBe("w1"); // an explicit drop rebinds, it doesn't focus
    expect(container.querySelector(".qzk-plotwin")).not.toHaveClass("dropping"); // highlight cleared
  });

  it("a drop rebinds even a PINNED window (the explicit gesture beats the passive pin)", () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", datasetId: "d1", pinned: true }), win({ id: "w2" })],
      focusedWindowId: "w1",
    });
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1", datasetId: "d1", pinned: true })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireDrag(container.querySelector(".qzk-plotwin")!, "drop", datasetTransfer("d2"));
    const s = useApp.getState();
    expect(s.plotWindows.find((w) => w.id === "w1")?.datasetId).toBe("d2"); // rebound despite the pin
    expect(s.plotWindows).toHaveLength(2); // no retarget window spawned
  });

  it("the ⚲ pin button toggles this window's pin via the store (pressed state follows)", () => {
    const { getByLabelText, rerender } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.click(getByLabelText("Pin window"));
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.pinned).toBe(true);
    // Re-render with the updated record (the prop is a snapshot in this harness).
    rerender(
      <PlotWindowFrame win={win({ id: "w1", pinned: true })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const unpin = getByLabelText("Unpin window");
    expect(unpin).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(unpin);
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.pinned).toBe(false);
  });

  it("clicking the pin button does not also start a title-bar drag", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = geomOf("w1");
    fireEvent.pointerDown(getByLabelText("Pin window"), { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50 });
    expect(geomOf("w1")).toEqual(before);
  });
});

// ── GUI_INTERACTION #3 sub-item 2b: reveal every eligible drop target the
// moment a dataset drag starts, not only the one the pointer happens to hover.

describe("PlotWindowFrame — resting 'drop-candidate' highlight (GUI_INTERACTION #3 sub-item 2b)", () => {
  const data = { time: [1], values: [[1]], labels: ["m"], units: [""], metadata: {} };

  beforeEach(() => {
    useApp.setState({ datasets: [{ id: "d1", name: "a", data }], activeDrag: null });
  });

  it("lights up the moment a dataset drag starts elsewhere — the pointer never has to hover it", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused={false} datasetName={undefined}>
        <div>content</div>
      </PlotWindowFrame>,
    );
    const frame = container.querySelector(".qzk-plotwin")!;
    expect(frame).not.toHaveClass("drop-candidate");
    act(() => useApp.setState({ activeDrag: { kind: "dataset", id: "d1" } }));
    expect(frame).toHaveClass("drop-candidate");
    act(() => useApp.setState({ activeDrag: null }));
    expect(frame).not.toHaveClass("drop-candidate");
  });

  it("never candidate-highlights a snapshot/panel window — same guard the real drop uses", () => {
    useApp.setState({ activeDrag: { kind: "dataset", id: "d1" } });
    const { container } = render(
      <PlotWindowFrame
        win={win({ id: "s1", kind: "snapshot", datasetId: null })}
        focused={false}
        datasetName={undefined}
      >
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(container.querySelector(".qzk-plotwin")).not.toHaveClass("drop-candidate");
  });

  it("doesn't double up with the stronger 'dropping' highlight on the actually-hovered frame", () => {
    const { container } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused={false} datasetName={undefined}>
        <div>content</div>
      </PlotWindowFrame>,
    );
    const frame = container.querySelector(".qzk-plotwin")!;
    fireDrag(frame, "dragover", datasetTransfer("d1"));
    expect(frame).toHaveClass("dropping");
    expect(frame).not.toHaveClass("drop-candidate");
  });
});

// ── GUI_INTERACTION #3 sub-item 4: a menu path for the rebind gesture — until
// this landed, dropping a Library row on a frame was the ONLY way to rebind.

describe("PlotWindowFrame — 'Rebind to…' menu path (GUI_INTERACTION #3 sub-item 4)", () => {
  const data = { time: [1], values: [[1]], labels: ["m"], units: [""], metadata: {} };

  beforeEach(() => {
    useApp.setState({
      datasets: [
        { id: "d1", name: "a", data },
        { id: "d2", name: "b", data },
      ],
    });
  });

  it("opens a picker listing every dataset (current binding disabled) and rebinds on pick", () => {
    const { getByLabelText, getByRole } = render(
      <PlotWindowFrame win={win({ id: "w1", datasetId: "d1" })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    fireEvent.click(getByLabelText("Rebind window to another dataset"));
    expect(getByRole("menuitem", { name: "a" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(getByRole("menuitem", { name: "b" }));
    expect(useApp.getState().plotWindows.find((w) => w.id === "w1")?.datasetId).toBe("d2");
  });

  it("is absent for a snapshot/panel window — same guard the drag gesture uses", () => {
    const { queryByLabelText } = render(
      <PlotWindowFrame
        win={win({ id: "s1", kind: "snapshot", datasetId: null })}
        focused={false}
        datasetName={undefined}
      >
        <div>content</div>
      </PlotWindowFrame>,
    );
    expect(queryByLabelText("Rebind window to another dataset")).not.toBeInTheDocument();
  });

  it("clicking it does not also start a title-bar drag", () => {
    const { getByLabelText } = render(
      <PlotWindowFrame win={win({ id: "w1" })} focused datasetName="a">
        <div>content</div>
      </PlotWindowFrame>,
    );
    const before = geomOf("w1");
    fireEvent.pointerDown(getByLabelText("Rebind window to another dataset"), {
      clientX: 5,
      clientY: 5,
      button: 0,
    });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50 });
    expect(geomOf("w1")).toEqual(before);
  });
});

describe("PlotWindowFrame position restored off the canvas", () => {
  it("re-clamps when only the position changes (an undo or a loaded workspace on a smaller canvas)", () => {
    const bounds = { width: 800, height: 600 };
    const frame = (w: PlotWindow) => (
      <PlotWindowFrame win={w} focused datasetName="ds1" bounds={bounds}>
        <div>content</div>
      </PlotWindowFrame>
    );
    const { rerender } = render(frame(win()));
    const far = win({ geometry: { x: 3000, y: 2000, w: 480, h: 360 } });
    useApp.setState({ plotWindows: [far] });
    rerender(frame(far));
    expect(geomOf("w1").x).toBeLessThan(800);
    expect(geomOf("w1").y).toBeLessThan(600);
  });
});
