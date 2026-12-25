import { beforeEach, describe, expect, it, vi } from "vitest";

import { withMenuAvailability } from "../commands/menuAvailability";
import { NEEDS_DATASET } from "../lib/menuReasons";
import { withFixRows } from "../components/overlays/ContextMenuRow";
import { useCommands } from "./commands";
import { fixFor, offerFix } from "./disabledFix";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const data = { time: [1], values: [[1]], labels: ["a"], units: [""], metadata: {} };

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null });
  useToasts.setState({ toasts: [] });
});

describe("disabled-command fixes", () => {
  it("offers Import data with nothing loaded, Select a dataset once there is data", () => {
    expect(fixFor(NEEDS_DATASET)?.label).toBe("Import data…");
    useApp.setState({ datasets: [{ id: "d1", name: "a", data }] });
    // One dataset: there is no choice to make, so the link selects it.
    const fix = fixFor(NEEDS_DATASET);
    expect(fix?.label).toBe("Select a dataset");
    fix?.run();
    expect(useApp.getState().activeId).toBe("d1");
  });
  it("lets the user pick when there are several datasets, and picks none itself", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "a", data }, { id: "d2", name: "b", data }], leftCollapsed: true });
    document.body.innerHTML = '<aside class="qzk-library"><div data-ds-id="d1" tabindex="0">a</div></aside>';
    const fix = fixFor(NEEDS_DATASET);
    expect(fix?.label).toBe("Select a dataset");
    fix?.run();
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-ds-id]")));
    expect(useApp.getState().activeId).toBeNull();
    expect(useApp.getState().leftCollapsed).toBe(false);
    document.body.innerHTML = "";
  });
  // The reasons are matched by their words: these fail if a command rewords one.
  it.each([
    ["dataset-math", "Import data…"],
    ["insert-sheet-graph", "Open a graph"],
  ])("links the reason %s really gives", (id, label) => {
    useApp.setState({ datasets: [{ id: "d1", name: "a", data }], activeId: "d1", plotWindows: [], editableFigures: [] });
    const [command] = withMenuAvailability([{ id, group: "Plot", label: id, run: () => {} }], useApp.getState);
    const why = command!.disabledReason;
    expect(fixFor(typeof why === "function" ? why() : why)?.label).toBe(label);
  });
  it("Open a graph runs the window command its host published", async () => {
    const run = () => useApp.setState({ status: "new graph" });
    useCommands.getState().setMenuCommands("test", [{ id: "window-new", group: "Window", label: "New graph window", run }]);
    fixFor("Open or save a graph first")?.run();
    await vi.waitFor(() => expect(useApp.getState().status).toBe("new graph"), { timeout: 10_000 });
    useCommands.getState().setMenuCommands("test", []);
  });
  it("keeps one notice however often a blocked control is pressed", () => {
    offerFix(NEEDS_DATASET);
    offerFix(NEEDS_DATASET);
    expect(useToasts.getState().toasts.map((t) => t.action?.label)).toEqual(["Import data…"]);
  });
  it("links nothing for a reason no single step fixes", () => {
    expect(fixFor("Already first.")).toBeNull();
    offerFix("Already first.");
    expect(useToasts.getState().toasts).toEqual([]);
  });
  it("adds one link row per fix to a menu list, and none otherwise", () => {
    const off = { label: "A", run: () => {}, disabled: true, title: NEEDS_DATASET };
    const rows = withFixRows([off, { ...off, label: "B" }]);
    expect(rows.map((r) => ("label" in r ? r.label : "-"))).toEqual(["A", "B", "-", "Import data…"]);
    const fine = [{ label: "C", run: () => {} }];
    expect(withFixRows(fine)).toBe(fine);
  });
});
