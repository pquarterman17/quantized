// The Statistics stage's "Export" button opens the SAME File > Export dialog (the real ParamDialog),
// for each Stat kind, and what it posts is the request the old inline button posted plus the two
// fields the dialog adds (`style`, `dpi`). Cancelling posts nothing.

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportCategoricalFigure, exportStatplotFigure } from "../../lib/api/figures";
import { activeStatExporter } from "../../lib/statStageBridge";
import type { Dataset } from "../../lib/types";
import ParamDialog from "../overlays/ParamDialog";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
  exportCategoricalFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "ed", name: "ed.csv",
  data: {
    time: [1, 2, 3, 4, 5, 6, 7, 8],
    values: [[4, 0], [1, 1], [3, 0], [2, 1], [5, 0], [1, 2], [2, 2], [6, 1]],
    labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["bolt", "nut", "washer"] },
  },
};

type Posted = { fmt?: string; style?: string; dpi?: number } & Record<string, unknown>;
const posted = (): Posted[] => [
  ...vi.mocked(exportStatplotFigure).mock.calls.map((c) => c[0] as unknown as Posted),
  ...vi.mocked(exportCategoricalFigure).mock.calls.map((c) => c[0] as unknown as Posted),
];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => !String(url).includes("qq") ? Promise.reject(new Error("offline")) : new Response(JSON.stringify({
    theoretical_quantiles: [-1, 0, 1], sample_quantiles: [1, 2, 3], slope: 1, intercept: 2, r_squared: 1, dist: "norm", n: 3,
  }), { status: 200, headers: { "content-type": "application/json" } })));
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "ed", selection: null, yKeys: [0, 1], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, history: [], future: [],
  });
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

const MODES = ["box", "violin", "strip", "cdf", "bar", "qq", "pareto"] as const;

describe("Stat Export button opens File > Export", () => {
  it.each(MODES)("%s: the dialog offers format, style and DPI, and posts the old request plus them", async (mode) => {
    useApp.setState({ statPicks: { mode, ...(mode === "pareto" ? { cols: { group: [1, "kind"], group2: null, value: [0, "cost"], facet: null, color: null } } : {}) } });
    render(<><StatStage /><ParamDialog /></>);
    const button = screen.getByRole("button", { name: /Export/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    // The old inline button: the stage's exporter called straight, no style / DPI.
    await activeStatExporter(useApp.getState())!("png");
    const before = posted();
    expect(before.length).toBe(1);

    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: /Export figure/ });
    expect(within(dialog).getByLabelText("Format")).toHaveValue("pdf");
    expect(within(dialog).getByLabelText("Style")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText(/DPI/)).toHaveValue("300"));
    await userEvent.selectOptions(within(dialog).getByLabelText("Format"), "png");
    await userEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    await waitFor(() => expect(posted().length).toBe(2));
    const [old, viaDialog] = posted();
    expect(viaDialog).toEqual({ ...old, style: "default", dpi: 300 });
    expect(viaDialog.fmt).toBe("png");
  });

  it("cancel posts nothing and leaves the button usable", async () => {
    useApp.setState({ statPicks: { mode: "box" } });
    render(<><StatStage /><ParamDialog /></>);
    const button = screen.getByRole("button", { name: /Export/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: /Export figure/ });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posted()).toEqual([]);
    expect(button).not.toBeDisabled();
  });

  it("an SVG through the dialog is the old SVG request (vector ignores the DPI)", async () => {
    useApp.setState({ statPicks: { mode: "box" } });
    render(<><StatStage /><ParamDialog /></>);
    const button = screen.getByRole("button", { name: /Export/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    await activeStatExporter(useApp.getState())!("svg");
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: /Export figure/ });
    await userEvent.selectOptions(within(dialog).getByLabelText("Format"), "svg");
    await userEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    await waitFor(() => expect(posted().length).toBe(2));
    const [old, viaDialog] = posted();
    expect(viaDialog).toEqual({ ...old, style: "default", dpi: 300 });
  });
});
