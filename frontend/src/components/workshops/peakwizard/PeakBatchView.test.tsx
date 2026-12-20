// Peak analyzer "Batch" mode end to end over a stubbed backend (audit P2.4
// slice 4): prepare → one job → poll → table; progress n/N; per-dataset
// failure isolation; cancel mid-fit through the job API; a failed job; the
// table's null-stderr reasons and SSR/χ² labels; CSV; "Add as table" with
// provenance; and the panel's mode switch keeping a batch alive. Every wait
// is on rendered STATE, never on a mock having been called.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PeakBatchResult } from "../../../lib/api/peakBatch";
import { DEFAULT_RECIPE, type PeakRecipe } from "../../../lib/peakwizard";
import type { Dataset } from "../../../lib/types";
import { usePendingOps } from "../../../store/pendingOps";
import { analysisResultsReset } from "../peaks/batchIntegrateTestSetup";
import { useApp } from "../../../store/useApp";
import { modelFitResponse } from "./modelFit.testkit";
import PeakBatchView from "./PeakBatchView";
import PeakWizardPanel from "./PeakWizardPanel";

const { findMock, saveMock } = vi.hoisted(() => ({ findMock: vi.fn(), saveMock: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: findMock,
}));
vi.mock("../../../lib/download", () => ({ saveBlob: saveMock }));

const N = 30;
const ds = (id: string, labels: string[]): Dataset => ({
  id, name: `scan ${id}`,
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => labels.map((_, c) => (c === 0 ? 20 + i * 0.2 : 1 + Math.exp(-((i - 15) ** 2) / 4)))),
    labels, units: labels.map(() => ""), metadata: {},
  },
});
const A = ds("a", ["2theta", "I"]);
const B = ds("b", ["2theta", "Counts"]); // no "I": a prepare-stage error row
const C = ds("c", ["2theta", "I"]);
const RECIPE: PeakRecipe = { ...DEFAULT_RECIPE, name: "two peaks" };

function fitRow(id: string) {
  const { curves: _c, correlation: _r, ...fit } = modelFitResponse();
  return { id, status: "ok" as const, error: null, fit };
}

// A tiny fake of the job API: snapshots are served from `script`, the last
// one repeating; a cancel flips the job to "cancelled" on the next poll.
let posted: { items: { id: string }[]; item_deadline_s?: number; total_deadline_s?: number }[] = [];
let script: { status: string; progress: number; message: string; error?: string }[] = [];
let cancelled = false;
let result: PeakBatchResult;

function json(v: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } }));
}

const realResolve = useApp.getState().resolveDataset;

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  useApp.setState({ resolveDataset: realResolve });
  posted = [];
  cancelled = false;
  script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }, { status: "done", progress: 1, message: "fitted 2/2" }];
  result = { rows: [fitRow("i0"), fitRow("i2")], n_items: 2, n_ok: 2, n_failed: 0, n_not_run: 0, stopped: null };
  findMock.mockResolvedValue({
    peaks: [
      { center: 23, height: 1, bg: 0, fwhm: 0.6, prominence: 1, localSNR: 20, area: null },
      { center: 24, height: 0.5, bg: 0, fwhm: 0.6, prominence: 0.5, localSNR: 10, area: null },
    ],
    background: [],
  });
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (url === "/api/peaks/model-fit-batch") {
      posted.push(JSON.parse(init!.body as string) as { items: { id: string }[] });
      return json({ job_id: "j1", n_items: 2 });
    }
    if (url === "/api/jobs/j1/cancel") {
      cancelled = true;
      return json({ status: "running", progress: 0.5, message: "fitting 1/2" });
    }
    if (url === "/api/jobs/j1/result") return json({ id: "j1", status: "done", result });
    if (url === "/api/jobs/j1") {
      if (cancelled) return json({ status: "cancelled", progress: 0.5, message: "fitting 1/2" });
      return json(script.length > 1 ? script.shift() : script[0]);
    }
    return json({ detail: `unexpected ${url}` }, 500);
  });
  useApp.setState({ datasets: [A, B, C], activeId: "a", xKey: 0, yKeys: [1], seriesOrder: null, errKeys: {}, selectedIds: ["a", "b", "c"], ...analysisResultsReset });
});
afterEach(() => vi.unstubAllGlobals());

const status = () => screen.getByRole("status", { name: "batch status" });

async function runAll(recipes: PeakRecipe[] = [RECIPE]) {
  render(<PeakBatchView recipes={recipes} current="two peaks" pollMs={5} />);
  fireEvent.click(screen.getByRole("button", { name: "Library selection (3)" }));
  fireEvent.click(screen.getByRole("button", { name: "Run batch" }));
}

// A failed row's reason has the table's full width in the row right under it (data-why).
const whyOf = (row: Element): Element => (row.nextElementSibling?.hasAttribute("data-why") ? row.nextElementSibling : row);

describe("PeakBatchView", () => {
  it("runs the recipe over every picked dataset and isolates the one that cannot be prepared", async () => {
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("done · fitted 2/3 datasets"));
    expect(screen.getByLabelText("batch progress").parentElement).toHaveTextContent("2/2");
    // One job with the two prepared datasets; B never reached the server.
    expect(posted).toHaveLength(1);
    expect(posted[0].items.map((i) => i.id)).toEqual(["i0", "i2"]);
    const table = screen.getByRole("table", { name: "batch results" });
    const rows = within(table).getAllByRole("row").slice(1).filter((r) => !r.hasAttribute("data-why"));
    expect(rows.map((r) => r.getAttribute("data-status"))).toEqual(["converged", "converged", "error", "converged", "converged"]);
    expect(whyOf(rows[2])).toHaveTextContent('needs I; this sheet has ');
  });

  it("labels the objective honestly and explains every missing error", async () => {
    await runAll();
    const table = await screen.findByRole("table", { name: "batch results" });
    const objectives = [...table.querySelectorAll("[data-objective]")].map((e) => e.getAttribute("data-objective"));
    expect(new Set(objectives)).toEqual(new Set(["SSR", "red. SSR"]));
    expect(table.textContent).not.toContain("χ²");
    const dashes = [...table.querySelectorAll("[data-no-error]")];
    expect(dashes.length).toBeGreaterThan(0);
    for (const d of dashes) expect(d.getAttribute("title")).toMatch(/fixed|bound|tied|undetermined|converg/);
  });

  it("labels a weighted fit's objective χ²", async () => {
    const { curves: _c, correlation: _r, ...fit } = modelFitResponse({
      weighted: true, metrics: { objective: "chi2", chi2: 9.5, reduced_chi2: 1.1 },
    });
    result = { ...result, rows: [{ id: "i0", status: "ok", error: null, fit }, fitRow("i2")] };
    await runAll();
    const table = await screen.findByRole("table", { name: "batch results" });
    const labels = [...table.querySelectorAll("[data-objective]")].map((e) => `${e.getAttribute("data-objective")}=${e.textContent}`);
    expect(labels.slice(0, 2)).toEqual(["χ²=χ² 9.5", "red. χ²=red. χ² 1.1"]);
    expect(labels.slice(-2)).toEqual(["SSR=SSR 0.012", "red. SSR=red. SSR 0.012"]);
  });

  it("sorts by a column (missing values last)", async () => {
    await runAll();
    const table = await screen.findByRole("table", { name: "batch results" });
    fireEvent.click(within(table).getByRole("button", { name: "Center" }));
    fireEvent.click(within(table).getByRole("button", { name: /Center/ }));
    const rows = within(table).getAllByRole("row").slice(1).filter((r) => !r.hasAttribute("data-why"));
    expect(rows.map((r) => r.getAttribute("data-status"))).toEqual(["converged", "converged", "converged", "converged", "error"]);
    expect(rows[0]).toHaveTextContent("scan a");
    expect(rows[0].querySelectorAll("td")[4]).toHaveTextContent(/^4/);
  });

  it("shows a phase-labelled progress bar that stays full after the run", async () => {
    script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }];
    await runAll();
    await waitFor(() => expect(screen.getByLabelText("batch progress").parentElement).toHaveTextContent("Fitting 1/2"));
    expect(screen.getByLabelText("batch progress")).toHaveAttribute("max", "2");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(status()).toHaveTextContent("cancelled"));
    expect(screen.getByLabelText("batch progress").parentElement).toHaveTextContent(/^Cancelled/);
  });

  it("cancel mid-fit goes through the job API and ends as cancelled with no table", async () => {
    script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }];
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("fitting · fitting 1/2"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(status()).toHaveTextContent("cancelled · cancelled — no results were kept"));
    expect(cancelled).toBe(true);
    expect(screen.queryByRole("table", { name: "batch results" })).toBeNull();
    expect(screen.getByRole("button", { name: "Run batch" })).toBeEnabled();
  });

  it("the batch is one op in the shared StatusBar ops: its progress, and a Cancel there that cancels the job", async () => {
    script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }];
    await runAll();
    await waitFor(() => expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Peak batch 50% · fitting 1/2"]));
    usePendingOps.getState().ops[0].cancel?.();
    await waitFor(() => expect(status()).toHaveTextContent("cancelled · cancelled — no results were kept"));
    expect(cancelled).toBe(true);
    await waitFor(() => expect(usePendingOps.getState().ops).toEqual([]));
  });

  it("the StatusBar op ends when the batch finishes, and when the view closes mid-fit", async () => {
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("done · fitted 2/3 datasets"));
    expect(usePendingOps.getState().ops).toEqual([]);
  });

  it("a failed job shows the backend's error", async () => {
    script = [{ status: "error", progress: 0.1, message: "", error: "job queue full (32 pending >= 32)" }];
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("failed"));
    expect(screen.getByText("job queue full (32 pending >= 32)")).toBeInTheDocument();
  });

  it("exports the table as CSV", async () => {
    await runAll();
    await screen.findByRole("table", { name: "batch results" });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    const [blob, name] = saveMock.mock.calls[0] as [Blob, string];
    expect(name).toBe("peak-batch-two_peaks.csv");
    const lines = (await blob.text()).split("\n");
    expect(lines[0]).toMatch(/^dataset,peak,shape,status,error,center,center_stderr/);
    expect(lines).toHaveLength(6);
    expect(lines[3]).toContain('scan b,,,error,"needs I; this sheet has ');
  });

  it("adds the table to the library with the recipe and sources as provenance", async () => {
    await runAll();
    await screen.findByRole("table", { name: "batch results" });
    fireEvent.click(screen.getByRole("button", { name: "Add as table" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    const added = useApp.getState().datasets[3];
    expect(added.name).toBe("Peak batch — two peaks (3 datasets)");
    const prov = added.data.metadata.peakBatch as { recipeName: string; sources: { name: string }[]; recipe: PeakRecipe };
    expect(prov.recipeName).toBe("two peaks");
    expect(prov.recipe.fit.engine).toBe("model");
    expect(prov.sources.map((s) => s.name)).toEqual(["scan a", "scan b", "scan c"]);
    expect((added.data.metadata.text_columns as Record<string, string[]>).Dataset).toHaveLength(5);
  });

  it("records the X column each worksheet was fitted against (resolved by name), not its time axis (acceptance C9)", async () => {
    await runAll();
    await screen.findByRole("table", { name: "batch results" });
    fireEvent.click(screen.getByRole("button", { name: "Add as table" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    const { items } = useApp.getState().analysisResults[0]!.parameters!["inputs"] as { items: { datasetId: string; xLabel: string; xRange: number[] }[] };
    expect(items.map((i) => [i.datasetId, i.xLabel, i.xRange[0]])).toEqual([["a", "2theta", 20], ["b", "2theta", 20], ["c", "2theta", 20]]);
    expect(items[0]!.xRange[1]).toBeCloseTo(25.8, 9); // the 2theta channel, not the time axis (0 to 29)
  });

  // Lane RL2. Fail-before: a second "Add as table" wrote a second identical
  // worksheet, with no Library result and no stale mark.
  it("a repeat Add as table creates no duplicate, is one undo step, and goes stale with a fitted source", async () => {
    await runAll();
    await screen.findByRole("table", { name: "batch results" });
    const add = screen.getByRole("button", { name: "Add as table" });
    fireEvent.click(add);
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    fireEvent.click(add);
    expect(useApp.getState().datasets).toHaveLength(4);
    expect(useApp.getState().analysisResults).toHaveLength(1);
    expect(useApp.getState().history).toHaveLength(1);
    expect(useApp.getState().status).toContain("already added");
    const tableId = useApp.getState().datasets[3].id;
    act(() => {
      useApp.setState((s) => ({ datasets: s.datasets.map((d) => d.id === "c" ? { ...d, data: { ...d.data, time: [...d.data.time.slice(0, -1), 99] } } : d) }));
      useApp.getState().touchDataset("c");
    });
    expect(useApp.getState().staleDatasets).toEqual([tableId]);
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(3);
    expect(useApp.getState().analysisResults).toHaveLength(0);
  });

  it("puts a metadata field on the table's X, sorted, blank and reported for a dataset without it", async () => {
    const withT = (d: Dataset, t: string): Dataset => ({ ...d, data: { ...d.data, metadata: { Temperature: t } } });
    useApp.setState({ datasets: [withT(A, "300 K"), B, withT(C, "100 K")] });
    await runAll();
    await screen.findByRole("table", { name: "batch results" });
    fireEvent.change(screen.getByLabelText("summary X from"), { target: { value: `meta:${JSON.stringify(["Temperature"])}` } });
    fireEvent.click(screen.getByLabelText("Sort rows by X"));
    fireEvent.click(screen.getByRole("button", { name: "Add as table" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    const added = useApp.getState().datasets[3]!;
    const dsNames = (added.data.metadata.text_columns as Record<string, string[]>).Dataset;
    // scan c (100 K) first, then scan a (300 K) rows, the unmeasured scan b last and blank.
    expect(dsNames[0]).toBe("scan c");
    expect(added.data.time[0]).toBe(100);
    expect(added.data.time.at(-1)).toBeNaN();
    expect(dsNames.at(-1)).toBe("scan b");
    expect(added.data.metadata.x_column_name).toBe("Temperature");
    expect(useApp.getState().status).toContain("left blank");
    expect(useApp.getState().status).toContain("scan b");
  });

  it("says why it cannot run", () => {
    render(<PeakBatchView recipes={[]} current="" pollMs={5} />);
    expect(screen.getByRole("button", { name: "Run batch" })).toBeDisabled();
    expect(screen.getByText(/save a recipe first/)).toBeInTheDocument();
  });

  it("refuses a Classic-engine recipe", () => {
    const classic = { ...RECIPE, fit: { ...RECIPE.fit, engine: "classic" as const } };
    render(<PeakBatchView recipes={[classic]} current="two peaks" pollMs={5} />);
    expect(screen.getByRole("button", { name: "Run batch" })).toBeDisabled();
    expect(screen.getByText(/uses the Classic engine/)).toBeInTheDocument();
  });

  it("when nothing can be prepared, no job is queued and every row says why", async () => {
    findMock.mockResolvedValue({ peaks: [], background: [] });
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("no dataset could be prepared"));
    expect(posted).toHaveLength(0);
    const rows = within(screen.getByRole("table", { name: "batch results" })).getAllByRole("row").slice(1).filter((r) => !r.hasAttribute("data-why"));
    expect(rows).toHaveLength(3);
    expect(whyOf(rows[0])).toHaveTextContent("no peaks found");
  });

  it("a dataset that fails to LOAD is an error row, and the batch still finishes", async () => {
    useApp.setState({
      resolveDataset: (id: string) => (id === "c" ? Promise.reject(new Error("disk gone")) : realResolve(id)),
    });
    result = { ...result, rows: [fitRow("i0")] };
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("done"));
    const rows = within(screen.getByRole("table", { name: "batch results" })).getAllByRole("row").slice(1).filter((r) => !r.hasAttribute("data-why"));
    expect(rows.map((r) => r.getAttribute("data-status"))).toEqual(["converged", "converged", "error", "error"]);
    expect(whyOf(rows[3])).toHaveTextContent("could not load the dataset: disk gone");
    expect(posted[0].items.map((i) => i.id)).toEqual(["i0"]);
  });

  it("prepares datasets concurrently but keeps the rows in the picked order", async () => {
    let release: (v: unknown) => void = () => undefined;
    const found = await findMock.getMockImplementation()?.({});
    findMock.mockReturnValueOnce(new Promise((r) => { release = r; })); // A: slow
    await runAll();
    // B fails fast and C finishes while A is still out: that is 2/3 — a
    // sequential run would sit at 0/3 behind A.
    await waitFor(() => expect(status()).toHaveTextContent("preparing · preparing 2/3"));
    release(found ?? { peaks: [], background: [] });
    await waitFor(() => expect(status()).toHaveTextContent("done"));
    const names = within(screen.getByRole("table", { name: "batch results" })).getAllByRole("row").slice(1).filter((r) => !r.hasAttribute("data-why"))
      .map((r) => r.querySelector("td")?.textContent);
    expect(names).toEqual(["scan a", "scan a", "scan b", "scan c", "scan c"]);
  });

  it("sends a per-fit budget and a total deadline scaled to the item count", async () => {
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("done"));
    expect(posted[0].item_deadline_s).toBe(10);
    expect(posted[0].total_deadline_s).toBe(50);
  });

  it("weights each fit by that dataset's own error column, and leaves one without unweighted", async () => {
    const withErr = (id: string, extra: Partial<Dataset> = {}): Dataset => ({ ...ds(id, ["2theta", "I", "dI"]), ...extra });
    useApp.setState({
      datasets: [
        withErr("a"), // active: the live view's errKeys designate dI
        withErr("b", { errorRoles: [{ channel: 2, target: 1, axis: "y", side: "both" }] }), // stored role
        { ...ds("c", ["2theta", "I", "T"]), errorRoles: [] }, // none
      ],
      errKeys: { 1: 2 },
    });
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("done"));
    const items = posted[0].items as unknown as { x: number[]; y_err?: number[] }[];
    expect(items.map((i) => i.y_err?.length)).toEqual([items[0].x.length, items[1].x.length, undefined]);
    expect(items[0].y_err!.every((v) => v > 0)).toBe(true);
  });

  it("says when the batch time limit cut the last fit short", async () => {
    result = { ...result, stopped: "deadline" };
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("the batch reached its time limit — the last fit was cut short"));
  });

  it("exports the CSV in the order the table is sorted", async () => {
    await runAll();
    const table = await screen.findByRole("table", { name: "batch results" });
    fireEvent.click(within(table).getByRole("button", { name: "Center" }));
    fireEvent.click(within(table).getByRole("button", { name: /Center/ })); // descending
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    const [blob] = saveMock.mock.calls[0] as [Blob, string];
    const lines = (await blob.text()).split("\n").slice(1);
    const header = (await blob.text()).split("\n")[0].split(",");
    const centres = lines.map((l) => l.replace(/"([^"]|"")*"/g, "q").split(",")[header.indexOf("center")]); // the error row's reason is quoted and holds commas
    expect(centres).toEqual(["4", "4", "2.01", "2.01", ""]);
  });

  it("cancel while preparing stops at once and queues nothing, even when the pending request lands", async () => {
    let release: (v: unknown) => void = () => undefined;
    findMock.mockReturnValueOnce(new Promise((r) => { release = r; }));
    await runAll();
    await waitFor(() => expect(status()).toHaveTextContent("preparing · preparing 0/3"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(status()).toHaveTextContent("cancelled"));
    release({ peaks: [], background: [] });
    await new Promise((r) => setTimeout(r, 30));
    expect(status()).toHaveTextContent("cancelled");
    expect(posted).toHaveLength(0);
  });

  it("closing the view mid-fit cancels the job", async () => {
    script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }];
    const view = render(<PeakBatchView recipes={[RECIPE]} current="two peaks" pollMs={5} />);
    fireEvent.click(screen.getByRole("button", { name: "Library selection (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Run batch" }));
    await waitFor(() => expect(status()).toHaveTextContent("fitting · fitting 1/2"));
    expect(usePendingOps.getState().ops).toHaveLength(1);
    view.unmount();
    await waitFor(() => expect(cancelled).toBe(true));
    await waitFor(() => expect(usePendingOps.getState().ops).toEqual([]));
  });
});

describe("PeakWizardPanel mode switch", () => {
  it("keeps a running batch alive while the wizard is shown", async () => {
    script = [{ status: "running", progress: 0.5, message: "fitting 1/2" }];
    localStorage.clear();
    localStorage.setItem("qz.peakRecipes", JSON.stringify([RECIPE]));
    useApp.setState({ peakWizardOpen: true });
    render(<PeakWizardPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Batch" }));
    fireEvent.click(screen.getByRole("button", { name: "Library selection (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Run batch" }));
    await waitFor(() => expect(status()).toHaveTextContent("fitting · fitting 1/2"));
    fireEvent.click(screen.getByRole("tab", { name: "Wizard" }));
    expect(screen.getByText("Range & baseline", { selector: ".qzk-wizard-step *, .qzk-wizard-step" })).toBeInTheDocument();
    script = [{ status: "done", progress: 1, message: "fitted 2/2" }];
    fireEvent.click(screen.getByRole("tab", { name: "Batch" }));
    await waitFor(() => expect(status()).toHaveTextContent("done · fitted 2/3 datasets"));
    expect(cancelled).toBe(false);
  });
});
