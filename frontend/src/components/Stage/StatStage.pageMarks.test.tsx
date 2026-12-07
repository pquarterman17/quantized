// An Origin box page's colour legend and stars on the REAL Statistics stage and store: the controls a user touches (hide / show, delete,
// undo), the Legend setting, the columns changed under the page (reversed, dropped), the notice, and the export request the real exporter
// builds. Each case reads what the real painter draws and what the exporter posts. (`statPageMarks.test.ts` holds the pure rules.)

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsBox } from "../../lib/api";
import { activeStatExporter, type StatStageRequest } from "../../lib/statStageBridge";
import type { Dataset } from "../../lib/types";
import { deleteColumns } from "../../store/worksheetColumns";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import type { StatDrawData } from "./statRender";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
const held = vi.hoisted(() => ({ painted: [] as unknown[], real: null as null | ((c: unknown, h: unknown, d: unknown) => void) }));
vi.mock("./statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("./statRender")>();
  held.real = real.draw as never;
  return { ...real, draw: (_c: unknown, _h: unknown, d: unknown) => void held.painted.push(d) };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const COMMENTS = ["1", "1", "2", "2", "3", "3"];
const NOTES = [{ x: 1.5, y: 3.4, text: "***", anchor: "bc" as const }, { x: 4.01, y: 0.6, text: "**", anchor: "tc" as const }];
const DS: Dataset = {
  id: "page-ds", name: "Book1BC",
  data: {
    time: [0, 1, 2, 3, 4], labels: LETTERS, units: LETTERS.map(() => ""),
    values: [0, 1, 2, 3, 4].map((r) => LETTERS.map((_, c) => r + 1 + (c % 2) * 0.5)),
    metadata: { origin_column_names: LETTERS, column_comments: Object.fromEntries(LETTERS.map((l, i) => [l, COMMENTS[i]])) },
  } as never,
};
const BRACKETS = [{ x1: 1.2, y1: 3, x2: 2, y2: 3, bar: 3.5 }];
const EXTRA = {
  labelRow: "comments", labelPrefix: "Clip ", groupRow: "comments", legendLabels: ["5 m", "15 m"],
  legendBind: { ds: "page-ds", cols: LETTERS, levels: [0, 1, 0, 1, 0, 1] },
  stars: { ds: "page-ds", cols: LETTERS, notes: NOTES, brackets: BRACKETS },
};

/** Every text the real painter draws for `d`. */
function textsOf(d: StatDrawData): string[] {
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 40 }) : k === "fillText" ? (s: string) => texts.push(s) : () => undefined),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  held.real!({ getContext: () => ctx, width: 0, height: 0 }, { clientWidth: 800, clientHeight: 500 }, d);
  return texts;
}
const lastDraw = () => held.painted.at(-1) as StatDrawData | undefined;
const drawn = () => textsOf(lastDraw()!);
const hasStars = () => drawn().some((t) => t.includes("*"));
const hasLegend = () => drawn().includes("5 m");

beforeEach(() => {
  held.painted.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "page-ds", selection: null, yKeys: [0, 1, 2, 3, 4, 5], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "box", dist2Extra: EXTRA }, statMode: true, showLegend: true,
    history: [], future: [],
  } as never);
});

async function exported(): Promise<Record<string, unknown>> {
  const got: { req: StatStageRequest | null } = { req: null };
  const exporter = activeStatExporter({ polarMode: false, statMode: true })!;
  await act(async () => { await exporter("svg", { deliver: async (req) => void (got.req = req) }); });
  return got.req!.spec as unknown as Record<string, unknown>;
}

describe("an Origin box page's legend and stars on the stage", () => {
  it("draws the legend and the stars over the saved columns, and posts the same to the export", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw() && hasStars()).toBe(true));
    expect(hasLegend()).toBe(true);
    expect(screen.queryByTestId("stat-stars-note")).toBeNull();
    const spec = await exported();
    expect(spec.color_legend).toEqual(["5 m", "15 m"]);
    expect(spec.page_stars).toEqual(NOTES);
    expect(spec.page_brackets).toEqual(BRACKETS);
    expect(spec.kind).toBe("box");
    expect((spec.data as unknown[]).length).toBe(6); // the box axis the stars were measured on
  });

  it("hides and shows the stars with the real checkbox, deletes them with the real button, and undo brings them back", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw() && hasStars()).toBe(true));
    await userEvent.click(screen.getByRole("checkbox", { name: "Origin significance marks" }));
    await waitFor(() => expect(hasStars()).toBe(false));
    expect(hasLegend()).toBe(true); // the legend is not a star
    expect(screen.queryByTestId("stat-stars-note")).toBeNull();
    const hiddenSpec = await exported();
    expect(hiddenSpec.page_stars).toBeUndefined();
    expect(hiddenSpec.page_brackets).toBeUndefined(); // one switch for the stars and the brackets
    await userEvent.click(screen.getByRole("checkbox", { name: "Origin significance marks" }));
    await waitFor(() => expect(hasStars()).toBe(true));

    await userEvent.click(screen.getByRole("button", { name: "delete marks" }));
    await waitFor(() => expect(hasStars()).toBe(false));
    expect(screen.queryByRole("checkbox", { name: "Origin significance marks" })).toBeNull();
    expect((useApp.getState().statPicks.dist2Extra as { stars?: unknown }).stars).toBeUndefined();
    act(() => useApp.getState().undo());
    await waitFor(() => expect(hasStars()).toBe(true));
    expect(screen.getByRole("checkbox", { name: "Origin significance marks" })).toBeChecked();
  });

  it("follows the plot's Legend setting for the legend, on screen and in the export", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw() && hasLegend()).toBe(true));
    act(() => useApp.setState({ showLegend: false } as never));
    await waitFor(() => expect(hasLegend()).toBe(false));
    expect(hasStars()).toBe(true);
    const spec = await exported();
    expect(spec.color_legend).toBeUndefined();
    expect(spec.page_stars).toEqual(NOTES);
  });

  it("draws no stars for another order of the columns, says why, and keeps a TRUE legend: colours follow the columns", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw() && hasStars()).toBe(true));
    act(() => useApp.setState({ yKeys: [5, 4, 3, 2, 1, 0] } as never));
    await waitFor(() => expect(hasStars()).toBe(false));
    expect(screen.getByTestId("stat-stars-note")).toHaveTextContent(/not drawn.*order/);
    expect((await exported()).page_stars).toBeUndefined();
    expect(hasLegend()).toBe(true);
    expect((lastDraw() as unknown as { colorLevels: number[] }).colorLevels).toEqual([1, 0, 1, 0, 1, 0]); // G is still "15 m", now first
    expect((await exported()).color_levels).toEqual([1, 0, 1, 0, 1, 0]); // and so is the figure
    act(() => useApp.setState({ yKeys: [0, 1, 2, 3, 4, 5] } as never));
    await waitFor(() => expect(hasStars()).toBe(true));
    expect(screen.queryByTestId("stat-stars-note")).toBeNull();
  });

  it("draws no stars when a column is dropped but keeps the legend and every kept column's colour; no legend for an unbound column", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw() && hasStars()).toBe(true));
    act(() => useApp.setState({ yKeys: [1, 2, 3, 4, 5] } as never));
    await waitFor(() => expect(hasStars()).toBe(false));
    await waitFor(() => expect((lastDraw() as unknown as { colorLevels?: number[] }).colorLevels).toEqual([1, 0, 1, 0, 1]));
    expect(hasLegend()).toBe(true);
    expect(screen.getByTestId("stat-stars-note")).toBeInTheDocument();
    act(() => useApp.setState({ datasets: [{ ...DS, data: { ...DS.data, labels: [...LETTERS, "H"], units: [...LETTERS.map(() => ""), ""], values: DS.data.values.map((r) => [...r, 1]), metadata: { ...(DS.data.metadata as object), origin_column_names: [...LETTERS, "H"] } } }], yKeys: [0, 1, 2, 3, 4, 5, 6] } as never));
    await waitFor(() => expect(hasLegend()).toBe(false));
    expect(screen.getByTestId("stat-stars-note")).toHaveTextContent(/legend is not drawn: a drawn column is not one the page plotted/);
  });

  it("keeps every colour on its own data when the worksheet DELETES a column, and drops the stars (the real worksheet action)", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw()).toBeDefined());
    await waitFor(() => expect(hasStars()).toBe(true));
    act(() => deleteColumns("page-ds", [0])); // column B: every later column is one channel lower now
    await waitFor(() => expect((lastDraw() as unknown as { boxes: unknown[] }).boxes).toHaveLength(5));
    expect((lastDraw() as unknown as { colorLevels: number[] }).colorLevels).toEqual([1, 0, 1, 0, 1]);
    expect(hasLegend()).toBe(true);
    expect(hasStars()).toBe(false);
    act(() => useApp.getState().undo());
    await waitFor(() => expect(hasStars()).toBe(true));
  });

  it("draws nothing for the same column names on ANOTHER dataset, and does not touch the saved rule", async () => {
    const other: Dataset = { ...DS, id: "sheet-2", name: "Book2" };
    act(() => useApp.setState({ datasets: [DS, other], activeId: "sheet-2" } as never));
    render(<StatStage />);
    await waitFor(() => expect(lastDraw()).toBeDefined());
    await waitFor(() => expect(screen.getByTestId("stat-stars-note")).toHaveTextContent(/another dataset/));
    expect(hasStars()).toBe(false);
    expect((await exported()).page_stars).toBeUndefined();
    expect((useApp.getState().statPicks.dist2Extra as { stars?: { ds: string } }).stars?.ds).toBe("page-ds");
  });
});

// OverallError Graph6: Origin plots the sheet's X column A as the first box, then B and C.
const X = { ds: "x-ds", x: "A", at: 0, left: null, right: "B" };
const XDS: Dataset = {
  id: "x-ds", name: "Book1",
  data: {
    time: [1, 2, 3, 4, 5], labels: ["B", "C"], units: ["", ""],
    values: [[2, 3], [3, 5], [4, 6], [5, 8], [9, 9]],
    metadata: { origin_column_names: ["B", "C"], x_column_name: "A", x_column_long: "A", column_comments: { A: "PCAD", B: "DRF", C: "NN" } },
  } as never,
};

describe("the sheet's X column as a box", () => {
  const setup = (extra: object, yKeys = [0, 1]) => useApp.setState({
    datasets: [XDS], activeId: "x-ds", yKeys, statPicks: { mode: "box", dist2Extra: { labelRow: "comments", ...extra } },
  } as never);

  it("is drawn first, named by its own comment, and the other boxes keep their names", async () => {
    setup({ xBox: X });
    render(<StatStage />);
    await waitFor(() => expect((lastDraw() as unknown as { boxes?: unknown[] } | null)?.boxes).toBeDefined());
    const d = lastDraw() as StatDrawData & { boxes: { n: number; mean: number }[] };
    expect(d.boxes).toHaveLength(3);
    expect(d.boxes[0].mean).toBeCloseTo(3, 9); // column A is the sheet's X values 1..5
    expect(d.boxes[1].mean).toBeCloseTo(4.6, 9); // B
    expect(d.boxes[2].mean).toBeCloseTo(6.2, 9); // C
    const texts = drawn();
    for (const name of ["PCAD", "DRF", "NN"]) expect(texts).toContain(name);
    expect(texts.indexOf("PCAD")).toBeLessThan(texts.indexOf("DRF"));
  });

  it("is not drawn for another dataset in the window or for other picked Y columns, and the user takes it out and back with one undo each", async () => {
    setup({ xBox: X });
    render(<StatStage />);
    await waitFor(() => expect((lastDraw() as unknown as { boxes?: unknown[] } | null)?.boxes).toHaveLength(3));
    await userEvent.click(screen.getByRole("checkbox", { name: "X column box" }));
    await waitFor(() => expect((lastDraw() as unknown as { boxes: unknown[] }).boxes).toHaveLength(2));
    expect(drawn()).not.toContain("PCAD");
    act(() => useApp.getState().undo());
    await waitFor(() => expect((lastDraw() as unknown as { boxes: unknown[] }).boxes).toHaveLength(3));
    act(() => useApp.setState({ yKeys: [1] } as never));
    await waitFor(() => expect((lastDraw() as unknown as { boxes: unknown[] }).boxes).toHaveLength(1)); // other Y columns: no X box
    act(() => useApp.setState({ yKeys: [0, 1], datasets: [XDS, { ...XDS, id: "other-x", name: "Book2" }], activeId: "other-x" } as never));
    await waitFor(() => expect((lastDraw() as unknown as { boxes: unknown[] }).boxes).toHaveLength(2)); // another dataset: no X box
  });
});
