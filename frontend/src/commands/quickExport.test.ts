// Quick export: which format, which settings, and the first-time question.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ask: vi.fn(), exportFigure: vi.fn(async () => {}) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: mocks.ask }));
vi.mock("../lib/api/figures", async (actual) => ({ ...(await actual<typeof import("../lib/api/figures")>()), exportFigure: mocks.exportFigure }));

import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { forgetFigureExports, lastFigureExport, rememberFigureExport } from "../lib/exportAgain";
import { exportPrefsSlot, EXPORT_PREF_DEFAULTS } from "../lib/exportPrefs";
import { runQuickExport } from "./quickExport";
import { quickExportFormat } from "../lib/quickExportFormat";
import { quickExportSlot } from "../lib/quickExportPrefs";

const data = { time: [1, 2], values: [[10], [20]], labels: ["I"], units: ["cps"], metadata: {} };
const posted = () => (mocks.exportFigure.mock.calls.at(-1) as unknown as [Record<string, unknown>])[0];

beforeEach(() => {
  localStorage.clear();
  mocks.ask.mockReset();
  mocks.exportFigure.mockClear();
  forgetFigureExports();
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }], activeId: "a", focusedWindowId: null, plotWindows: [], pageSetup: null });
});

describe("the first Quick export", () => {
  it("asks once, offering Last used and every figure format, then exports", async () => {
    mocks.ask.mockResolvedValue({ format: "svg" });
    await runQuickExport(useApp.getState);
    const [, fields, opts] = mocks.ask.mock.calls[0]!;
    expect(fields[0].options).toEqual(["last", "pdf", "svg", "eps", "png", "tiff"]);
    expect(fields[0].hint).toContain("Preferences");
    expect(opts).toEqual({ confirmLabel: "Export" });
    expect(posted().fmt).toBe("svg");
    expect(quickExportSlot.load().format).toBe("svg");

    await runQuickExport(useApp.getState);
    expect(mocks.ask).toHaveBeenCalledTimes(1);
  });

  it("Cancel stores nothing and exports nothing", async () => {
    mocks.ask.mockResolvedValue(null);
    await runQuickExport(useApp.getState);
    expect(mocks.exportFigure).not.toHaveBeenCalled();
    expect(quickExportSlot.load().format).toBe("");
    expect(quickExportFormat()).toBeNull();
  });

  it("asks nothing when there is nothing to export", async () => {
    useApp.setState({ datasets: [], activeId: null });
    await runQuickExport(useApp.getState);
    expect(mocks.ask).not.toHaveBeenCalled();
  });
});

describe("the format", () => {
  it.each(["pdf", "svg", "eps", "png", "tiff"] as const)("a %s preference exports that", async (fmt) => {
    quickExportSlot.save({ format: fmt, last: "svg" });
    await runQuickExport(useApp.getState);
    expect(posted().fmt).toBe(fmt);
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it("Last used follows the export window and Quick export, and starts at the default format", async () => {
    quickExportSlot.save({ format: "last", last: "" });
    exportPrefsSlot.save({ ...EXPORT_PREF_DEFAULTS, format: "eps" });
    expect(quickExportFormat()).toBe("eps");
    await runQuickExport(useApp.getState);
    expect(posted().fmt).toBe("eps");

    // What every full-window export does (lib/exportAgain.ts).
    rememberFigureExport(useApp.getState(), { fmt: "tiff", run: () => {} });
    expect(quickExportFormat()).toBe("tiff");

    forgetFigureExports();
    quickExportSlot.save({ format: "png", last: "tiff" });
    await runQuickExport(useApp.getState);
    expect(quickExportSlot.load().last).toBe("png");
  });
});

describe("the settings", () => {
  it("a graph never exported uses the Preferences defaults, and stays unrecorded", async () => {
    quickExportSlot.save({ format: "pdf", last: "" });
    exportPrefsSlot.save({ ...EXPORT_PREF_DEFAULTS, stylePreset: "nature", dpi: 600 });
    await runQuickExport(useApp.getState);
    expect(posted()).toMatchObject({ fmt: "pdf", style: "nature" });
    expect(lastFigureExport(useApp.getState())).toBeNull();
  });

  it("a graph exported before repeats its own settings in the preferred format", async () => {
    quickExportSlot.save({ format: "svg", last: "" });
    const run = vi.fn();
    rememberFigureExport(useApp.getState(), { fmt: "png", run });
    await runQuickExport(useApp.getState);
    expect(run).toHaveBeenCalledWith("svg");
  });

  it("a repeat that fails says so, and the record is kept", async () => {
    quickExportSlot.save({ format: "pdf", last: "" });
    rememberFigureExport(useApp.getState(), { fmt: "pdf", run: () => Promise.reject(new Error("server said no")) });
    await runQuickExport(useApp.getState);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["export failed: server said no"]);
    expect(lastFigureExport(useApp.getState())).not.toBeNull();
  });
});
