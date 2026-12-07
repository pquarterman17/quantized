// The Sparkline label row (W20) through the real worksheet pane: off by default, switched on from the corner menu, one canvas for each
// column the header draws (not for the columns scrolled out of the window), the line breaking at a missing cell and leaving out
// excluded rows, and the choice saved with the sheet.

import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { serializeWorkspace } from "../../../lib/workspace";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const NAN = Number.NaN;
const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "w",
  name: "Spark",
  data: { time: [0, 1, 2, 3, 4], values: [[1, 5], [2, 4], [NAN, 3], [4, 2], [5, 1]], labels: ["A", "B"], units: ["", ""], metadata: {} },
  ...extra,
});
const st = () => useApp.getState();
const canvases = () => [...document.querySelectorAll<HTMLCanvasElement>(".qzk-grid-header canvas[data-label-row=spark]")];

/** A canvas context that records the paths it is asked to draw. */
function fakeContext() {
  const log: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => void log.push(`${k}${a.length ? `(${a.map((x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x)).join(",")})` : ""}`)),
    set: (t, k: string, v) => ((t[k] = v), true),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  return log;
}

beforeEach(() => useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "", selectedIds: [], selection: null }));
afterEach(() => vi.restoreAllMocks());

/** Switch the row on and let the painters finish: a line read for the first time is built in a task of its own. */
const turnOn = async () => {
  fireEvent.contextMenu(document.querySelector(".qzk-grid-header")!.firstElementChild!, { clientX: 5, clientY: 5 });
  clickMenuItem(/^Sparkline✓?$/);
  await settle();
};
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

describe("sparkline row", () => {
  it("is off by default: no canvas, the default header", async () => {
    fakeContext();
    render(<WorksheetPane datasetId="w" />);
    expect(canvases()).toHaveLength(0);
    expect(st().datasets[0].labelRows).toBeUndefined();
  });

  it("switched on, draws one canvas per drawn column, X included, as one undo step", async () => {
    fakeContext();
    render(<WorksheetPane datasetId="w" />);
    await turnOn();
    expect(st().datasets[0].labelRows).toEqual(["longName", "units", "comments", "spark"]);
    expect(canvases().map((c) => c.getAttribute("aria-label"))).toEqual(["Sparkline of X", "Sparkline of A", "Sparkline of B"]);
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(canvases()).toHaveLength(0);
  });

  it("breaks the line at the missing cell of column A and draws column B as one run", async () => {
    const log = fakeContext();
    render(<WorksheetPane datasetId="w" />);
    await turnOn();
    // per column: one beginPath/stroke per run. X (one run), A (two runs: rows 1-2 and 4-5), B (one run)
    expect(log.filter((l) => l === "beginPath")).toHaveLength(4);
    expect(log.filter((l) => l.startsWith("lineTo"))).toHaveLength(4 + 1 + 1 + 4); // X five points, A two and two, B five
  });

  it("builds a column read for the first time in a task of its own, not inside the click that switched the row on", async () => {
    const log = fakeContext();
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(document.querySelector(".qzk-grid-header")!.firstElementChild!, { clientX: 5, clientY: 5 });
    clickMenuItem(/^Sparkline✓?$/);
    expect(log.filter((l) => l === "beginPath")).toHaveLength(0); // the canvases are there, empty
    expect(canvases()).toHaveLength(3);
    await settle();
    expect(log.filter((l) => l === "beginPath")).toHaveLength(4);
  });

  it("leaves excluded rows out of the line", async () => {
    const log = fakeContext();
    useApp.setState({ datasets: [sheet({ excludedRows: [0, 1] })] });
    render(<WorksheetPane datasetId="w" />);
    await turnOn();
    // column A keeps rows 3-5: a missing one, then two values: one run of two points; X keeps three points
    expect(log.filter((l) => l === "beginPath")).toHaveLength(3);
  });

  it("draws only the columns the header shows: 200 columns put far fewer canvases in the header", async () => {
    fakeContext();
    const n = 200;
    const data = { time: [0, 1, 2], values: [0, 1, 2].map((r) => Array.from({ length: n }, (_, c) => r + c)), labels: Array.from({ length: n }, (_, c) => `c${c}`), units: Array.from({ length: n }, () => ""), metadata: {} };
    useApp.setState({ datasets: [{ id: "w", name: "Wide", data }] });
    render(<WorksheetPane datasetId="w" />);
    await turnOn();
    expect(canvases().length).toBeGreaterThan(0);
    expect(canvases().length).toBeLessThan(n);
    expect(canvases().length).toBe(document.querySelectorAll('.qzk-grid-header [role="columnheader"][data-col]').length);
  });

  it("repaints nothing while the header re-renders with the same data (the line comes from the cache)", async () => {
    const log = fakeContext();
    const { rerender } = render(<WorksheetPane datasetId="w" />);
    await turnOn();
    const painted = log.length;
    rerender(<WorksheetPane datasetId="w" />);
    await settle();
    expect(log.length).toBe(painted);
  });
  it("the header's own Sparklines item switches it on and off in one undo step each, per sheet, and the choice is saved with the sheet", async () => {
    fakeContext();
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(document.querySelector(".qzk-grid-header")!.firstElementChild!, { clientX: 5, clientY: 5 });
    clickMenuItem(/^Sparklines✓?$/);
    await settle();
    expect(canvases()).toHaveLength(3);
    expect(st().datasets[0].labelRows).toContain("spark");
    expect(JSON.parse(serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() })).datasets[0].labelRows).toContain("spark");
    fireEvent.contextMenu(document.querySelector(".qzk-grid-header")!.firstElementChild!, { clientX: 5, clientY: 5 });
    clickMenuItem(/^Sparklines✓?$/);
    expect(canvases()).toHaveLength(0);
    expect(st().history).toHaveLength(2);
  });

  it("is redrawn when a value is edited", async () => {
    const log = fakeContext();
    render(<WorksheetPane datasetId="w" />);
    await turnOn();
    const painted = log.length;
    act(() => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, values: d.data.values.map((v, r) => (r === 2 ? [9, 9] : v)) } })) })));
    await settle();
    expect(log.length).toBeGreaterThan(painted);
  });
});
