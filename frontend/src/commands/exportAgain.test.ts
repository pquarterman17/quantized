// "Export figure again": the last figure export of each graph, repeated without a dialog.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetFigureExports, lastFigureExport, rememberFigureExport } from "../lib/exportAgain";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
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

  it("a repeat that fails says so as an export failure, and leaves no unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      useToasts.setState({ toasts: [] });
      rememberFigureExport(useApp.getState(), { fmt: "pdf", run: () => Promise.reject(new Error("server said no")) });
      command().run();
      await vi.waitFor(() => expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["export failed: server said no"]));
      await new Promise((done) => setTimeout(done, 0)); // a rejection nobody handled is reported on the next turn
      expect(unhandled).not.toHaveBeenCalled();
      expect(useApp.getState().status).toBe("export failed: server said no");
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});
