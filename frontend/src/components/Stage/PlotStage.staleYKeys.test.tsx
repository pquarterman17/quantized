// A Y key past the last channel (a stale saved view, a column deleted under a view) is not a curve: the
// workspace plot renders, it does not crash on the missing label ("Cannot read properties of undefined
// (reading 'includes')", pass 27). `effectiveChannels` is the one reader every stage shares.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
});
import { effectiveChannels } from "../../lib/plotdata";
import type { DataStruct } from "../../lib/types";
import { allYKeysStale } from "../../lib/channelIndex";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { useApp } from "../../store/useApp";
import PlotStage from "./PlotStage";

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
const DATA: DataStruct = { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["v"], units: [""], metadata: {} };

beforeEach(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
// Unmount BEFORE dropping the stub: the plot viewport is lazy, and on a slow runner it mounted after this
// hook removed ResizeObserver but before Testing Library's own cleanup ran ("ResizeObserver is not defined").
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("an out-of-range Y key", () => {
  it("is not a plotted channel", () => {
    expect(effectiveChannels(DATA, [1], null)).toEqual([]);
    expect(effectiveChannels(DATA, [0, 1, 7], null)).toEqual([0]);
    expect(effectiveChannels(DATA, [1, 0], null, undefined, [1, 0])).toEqual([0]);
  });

  it.each([[-1], [-2], [0.5]])("a negative or fractional key %s is not a plotted channel (bug hunt 32)", (key) => {
    expect(effectiveChannels(DATA, [key], null)).toEqual([]);
    expect(effectiveChannels(DATA, [key, 0], null)).toEqual([0]);
  });

  it.each([[-1], [0.5]])("does not crash the workspace plot on setYKeys([%s])", async (key) => {
    useApp.setState({ datasets: [{ id: "a", name: "a.csv", data: DATA }], activeId: "a", xKey: null } as never);
    useApp.getState().setYKeys([key]);
    const { container } = render(<PlotStage />);
    await new Promise((r) => setTimeout(r, 100)); // an uncaught render error fails the run
    expect(container.firstChild).not.toBeNull();
  });

  it("does not crash the workspace plot (setYKeys([1]) on a one-channel dataset)", async () => {
    useApp.setState({ datasets: [{ id: "a", name: "a.csv", data: DATA }], activeId: "a", xKey: null } as never);
    useApp.getState().setYKeys([1]);
    expect(useApp.getState().yKeys).toEqual([1]);
    const { container } = render(<PlotStage />);
    await new Promise((r) => setTimeout(r, 100)); // an uncaught render error fails the run
    expect(container.firstChild).not.toBeNull();
  });
});

describe("a saved view whose only Y keys are gone (pass 28 U2)", () => {
  const WHY = "The saved view's Y column no longer exists: pick a Y column to plot";

  it("one predicate: effectiveChannels drops what allYKeysStale calls stale", () => {
    for (const keys of [[1], [-1], [0.5], [1e9], [1, -1]]) {
      expect(effectiveChannels(DATA, keys, null)).toEqual([]);
      expect(allYKeysStale(keys, DATA.labels.length)).toBe(true);
    }
    for (const keys of [[0], [0, 7], [], null]) expect(allYKeysStale(keys, DATA.labels.length)).toBe(false);
  });

  it("opens from a .dwk with a message, and a valid key beside a bad one draws without it", async () => {
    useApp.setState({ datasets: [{ id: "a", name: "a.csv", data: DATA }], activeId: "a", xKey: null } as never);
    useApp.getState().setYKeys([5]);
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    useApp.setState(useApp.getInitialState(), true);
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().yKeys).toEqual([5]);
    const { unmount } = render(<PlotStage />);
    expect(await screen.findByText(WHY)).toBeInTheDocument();
    unmount();
    useApp.getState().setYKeys([5, 0]);
    render(<PlotStage />);
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText(WHY)).toBeNull();
  });
});
