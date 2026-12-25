// Add to current graph: which dataset it targets, why it is blocked, and that its toast Undo is one step.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { addToCurrentGraph, addToGraphBlock, currentGraphTarget } from "./addToGraph";
import type { Dataset } from "./types";

const ds = (id: string): Dataset => ({ id, name: `${id}.csv`, data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } });

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [ds("a"), ds("b")], activeId: "a", plotWindows: [], focusedWindowId: null, history: [], future: [] });
});

describe("Add to current graph", () => {
  it("targets the focused plot window's dataset, else the active one", () => {
    expect(currentGraphTarget()).toBe("a");
    useApp.setState({ plotWindows: [{ id: "p", kind: "plot", datasetId: "b" } as never], focusedWindowId: "p" });
    expect(currentGraphTarget()).toBe("b");
  });

  it("says why it cannot add", () => {
    expect(addToGraphBlock(["a"])).toBe("Already on the graph.");
    expect(addToGraphBlock(["b"])).toBeNull();
    useApp.setState({ activeId: null });
    expect(addToGraphBlock(["b"])).toBe("No graph is open.");
  });

  it("offers an Undo that takes the added curves off again in one step", async () => {
    addToCurrentGraph(["b"]);
    await vi.waitFor(() => expect(useToasts.getState().toasts.some((t) => t.action?.label === "Undo")).toBe(true));
    expect(useApp.getState().history).toHaveLength(1);
    useToasts.getState().toasts.find((t) => t.action?.label === "Undo")!.action!.onClick();
    expect(useApp.getState().datasets).toEqual([ds("a"), ds("b")]);
    expect(useApp.getState().history).toHaveLength(0);
  });
});
