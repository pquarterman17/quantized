// The histogram's opt-in bins, height and cumulative line through the real Statistics stage: typed into the fields,
// the refusals beside them, the requests, the sparse save and the export (the numbers themselves are pinned against
// numpy / scipy in tests/test_stat_hist_opts.py; the wire by statHistOpts.test.ts).

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "h", name: "h.csv",
  data: { time: [1, 2, 3, 4, 5, 6], values: [[1], [2], [2], [3], [3], [9]], labels: ["v"], units: [""], metadata: {} },
};
const bodies: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    bodies.push(b);
    const opt = b.fixed || b.height || b.cumulative;
    const res = opt
      ? {
        edges: [0, 5, 10], height: b.height ?? "count", caption: "Percent", outside: 1, note: "1 value outside 0 to 10 is not shown",
        series: [{ counts: [50, 25], raw: [3, 2], n: 5, ...(b.cumulative ? { cumulative: [0, 60, 100] } : {}) }],
      }
      : { counts: [5, 1], edges: [1, 5, 9], centers: [3, 7], n_bins: 2, n: 6, density: false, bins: "fd" };
    return new Response(JSON.stringify(res), { status: 200, headers: { "content-type": "application/json" } });
  }));
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "h", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "histogram" }, history: [], future: [],
  });
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

const field = (name: string) => screen.getByRole("textbox", { name });

describe("histogram options in the Statistics stage", () => {
  it("starts as today: a rule request, blank fields with the rule's values as placeholders, nothing saved", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect(Object.keys(bodies[0]).sort()).toEqual(["bins", "data"]);
    await waitFor(() => expect(field("histogram bin width")).toHaveAttribute("placeholder", "4"));
    expect(field("histogram bin begin")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /cumulative/ })).not.toBeDisabled();
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("refuses a width that makes too many bins and an end below the begin, with the reason beside the field", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    await userEvent.type(field("histogram bin width"), "0.001");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent(/makes 8000 bins; at most 2000/);
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
    await userEvent.clear(field("histogram bin width"));
    await userEvent.type(field("histogram bin width"), "5");
    await userEvent.tab();
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra?.histFixed).toEqual({ width: 5 }));
    await userEvent.type(field("histogram bin begin"), "4");
    await userEvent.tab();
    await userEvent.type(field("histogram bin end"), "2");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent(/the end must be above the begin/);
    expect(useApp.getState().statPicks.dist2Extra?.histFixed).toEqual({ width: 5, begin: 4 });
  });

  it("sends fixed bins, a height and the cumulative line, saves them sparse and exports them with the Y title", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    await userEvent.type(field("histogram bin width"), "5");
    await userEvent.tab();
    await userEvent.type(field("histogram bin begin"), "0");
    await userEvent.tab();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "histogram closed side" }), "right");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "histogram height" }), "percent");
    await userEvent.click(screen.getByRole("checkbox", { name: /cumulative/ }));
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({
      fixed: { width: 5, begin: 0, closed: "right" }, height: "percent", cumulative: true,
    }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ histFixed: { width: 5, begin: 0, closed: "right" }, histHeight: "percent", histCum: true });
    expect(screen.getByRole("combobox", { name: "bins" })).toBeDisabled(); // the rule is not used

    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "histogram", y_label: "Percent", labels: ["v"] });
    expect(spec.dist3).toMatchObject({ type: "stack", stack: false, fixed: { width: 5, begin: 0, closed: "right" }, height: "percent", cumulative: true });

    // back to every default: nothing is saved
    await userEvent.click(screen.getByRole("checkbox", { name: /cumulative/ }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "histogram height" }), "default");
    await userEvent.clear(field("histogram bin width"));
    await userEvent.tab();
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toBeUndefined());
  });

  it("is one undo step per change", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    await userEvent.type(field("histogram bin width"), "5");
    await userEvent.tab();
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra?.histFixed).toEqual({ width: 5 }));
    const before = useApp.getState().history.length;
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "histogram height" }), "density");
    expect(useApp.getState().history).toHaveLength(before + 1);
    useApp.getState().undo();
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ histFixed: { width: 5 } });
    useApp.getState().undo();
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("offers the new fit curves", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    const fit = screen.getByRole("combobox", { name: "fit" });
    await userEvent.selectOptions(fit, "lognorm");
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ fit: "lognorm" }));
    expect(useApp.getState().statPicks.fit).toBe("lognorm");
  });
});
