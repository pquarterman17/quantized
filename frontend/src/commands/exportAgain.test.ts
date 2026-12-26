// "Export figure again": the last figure export of each graph, repeated without a dialog.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetFigureExports, lastFigureExport, rememberFigureExport } from "../lib/exportAgain";
import { useApp } from "../store/useApp";
import { buildFileCommands } from "./fileCommands";

const data = { time: [1, 2], values: [[10], [20]], labels: ["I"], units: ["cps"], metadata: {} };
const command = () => buildFileCommands(useApp.getState).find((a) => a.id === "export-figure-again")!;
const off = () => (command().disabled as () => boolean)();

beforeEach(() => {
  forgetFigureExports();
  useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }, { id: "b", name: "b.csv", data }], activeId: "a", focusedWindowId: null });
});

describe("Export figure again", () => {
  it("is off, with the reason, until the graph has been exported", () => {
    expect(off()).toBe(true);
    expect(command().disabledReason).toBe("Export this graph's figure once first");
  });

  it("names the last format and repeats it, per graph", async () => {
    const run = vi.fn();
    rememberFigureExport(useApp.getState(), { fmt: "svg", run });
    expect(off()).toBe(false);
    expect(command().labelFn!()).toBe("Export figure again as SVG");
    command().run();
    await vi.dynamicImportSettled();
    expect(run).toHaveBeenCalledTimes(1);
    useApp.setState({ activeId: "b" });
    expect(off()).toBe(true);
    expect(lastFigureExport(useApp.getState())).toBeNull();
  });
});
