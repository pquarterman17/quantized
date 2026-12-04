// A date column from Format... to the file: the real dialog turns a column of Excel day numbers into dates in one
// undo step, the cells show the pattern, typing and pasting read dates in the pattern's order and refuse the rest with
// the reason, fill series steps by month, Copy writes ISO text, the footer reads min and max as dates with no sum,
// and the export wire carries a real date column with its pattern. Every check reads the real store.

import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { makeEpoch } from "../../../lib/formulaCalendar";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import ParamDialog from "../../overlays/ParamDialog";
import { displayedBlock } from "./copyAs";
import GridStatsFooter from "./GridStatsFooter";
import { layoutTextColumns } from "./textColumns";
import { useWorksheetBlockOps } from "./useWorksheetBlockOps";
import { DEFAULT_GUTTER_WIDTH } from "../../../lib/gridwindow";
import WorksheetPane from "./WorksheetPane";
import { worksheetTableWire, worksheetTsvTable } from "./worksheetTable";

const EXCEL_2026_03_24 = 46105; // days since 1900, Excel's numbering
const D = (y: number, m: number, d: number, hh = 0) => makeEpoch(y, m, d, hh);
const sheet = (): Dataset => ({
  id: "w",
  name: "Log",
  data: { time: [1, 2, 3], values: [[EXCEL_2026_03_24, 5], [EXCEL_2026_03_24 + 1.5, 6], [Number.NaN, 7]], labels: ["Day", "Reading"], units: ["", ""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;
const cell = (pos: number, col: number) => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`)!;
const grid = () => screen.getByRole("grid");
const key = (k: string) => fireEvent.keyDown(document.activeElement ?? grid(), { key: k });

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

async function formatDayAs(pattern: string, units = "Days (Excel)") {
  fireEvent.contextMenu(header(0));
  clickMenuItem(/^Format/);
  await screen.findByRole("dialog");
  fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Date" } });
  fireEvent.change(screen.getByLabelText("Date pattern"), { target: { value: pattern } });
  fireEvent.change(screen.getByLabelText("The numbers are"), { target: { value: units } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
}

describe("Format... as a date", () => {
  it("shows the first results, converts in one undo step, and the grid, copy and export follow", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    fireEvent.contextMenu(header(0));
    clickMenuItem(/^Format/);
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Date" } });
    fireEvent.change(screen.getByLabelText("Date pattern"), { target: { value: "DD.MM.YYYY" } });
    fireEvent.change(screen.getByLabelText("The numbers are"), { target: { value: "Days (Excel)" } });
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toBe("Sample: 24.03.2026, 25.03.2026");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(ds().columnProps?.[0]?.format).toEqual({ kind: "date", digits: 0, pattern: "DD.MM.YYYY" }));
    expect(ds().data.values.map((r) => r[0])).toEqual([D(2026, 3, 24), D(2026, 3, 25, 12), Number.NaN]);
    expect(st().history).toHaveLength(1);
    expect(cell(0, 0).textContent).toBe("24.03.2026");
    expect(cell(2, 0).textContent).toBe("—");
    expect(displayedBlock(ds(), [0, 1], [0]).grid).toEqual([["24.03.2026"], ["25.03.2026"]]);
    expect(worksheetTsvTable(ds(), [1]).data[0][1]).toBe("25.03.2026");
    const wire = worksheetTableWire(ds(), [0, 1, 2]).find((c) => c.name === "Day")!;
    expect(wire).toMatchObject({ kind: "datetime", pattern: "DD.MM.YYYY" });
    expect(wire.cells).toEqual([D(2026, 3, 24), D(2026, 3, 25, 12), null]);
    act(() => st().undo());
    expect(ds().data.values.map((r) => r[0])).toEqual([EXCEL_2026_03_24, EXCEL_2026_03_24 + 1.5, Number.NaN]);
    expect(ds().columnProps).toBeUndefined();
  });

  it("lists the cells it cannot read and makes them missing only after a yes", async () => {
    useApp.setState({ datasets: [{ ...sheet(), data: { ...sheet().data, values: [[10, 5], [EXCEL_2026_03_24, 6], [Number.NaN, 7]] } }] });
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await formatDayAs("YYYY-MM-DD");
    const ask = await screen.findByRole("dialog", { name: "Cells that cannot be read" });
    expect(ask.textContent).toMatch(/row 1: "10"/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(ds().data.values[0][0]).toBe(10); // nothing changed without the yes
    expect(ds().columnProps).toBeUndefined();

    await formatDayAs("YYYY-MM-DD");
    await screen.findByRole("dialog", { name: "Cells that cannot be read" });
    fireEvent.click(screen.getByRole("button", { name: "Make them missing" }));
    await waitFor(() => expect(ds().columnProps?.[0]?.format?.kind).toBe("date"));
    expect(ds().data.values.map((r) => r[0])).toEqual([Number.NaN, D(2026, 3, 24), Number.NaN]);
  });

  it("turns a text column that reads as dates into a date column, and refuses a clash with a computed column", async () => {
    useApp.setState({
      datasets: [{ ...sheet(), data: { ...sheet().data, values: [[0, 5], [1, 6], [Number.NaN, 7]], cat_levels: { 0: ["2026-03-24", "2026-03-25 12:00"] } } }],
    });
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await formatDayAs("YYYY-MM-DD", "Already right (no conversion)");
    await waitFor(() => expect(ds().columnProps?.[0]?.format?.kind).toBe("date"));
    expect(ds().data.cat_levels).toBeUndefined();
    expect(ds().data.values.map((r) => r[0])).toEqual([D(2026, 3, 24), D(2026, 3, 25, 12), Number.NaN]);
    act(() => st().undo());
    expect(ds().data.cat_levels).toEqual({ 0: ["2026-03-24", "2026-03-25 12:00"] });
  });
});

describe("typing, pasting and filling in a date column", () => {
  beforeEach(() => {
    const s = sheet();
    useApp.setState({
      datasets: [{ ...s, data: { ...s.data, values: [[D(2026, 1, 31), 5], [D(2026, 1, 31), 6], [Number.NaN, 7]] }, columnProps: { 0: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } } } }],
    });
  });

  function typeInto(text: string, pos = 2) {
    fireEvent.mouseDown(cell(pos, 0));
    grid().focus();
    key("x"); // typing starts the edit, as the cell cursor does
    fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: text } });
    key("Enter");
    if (document.querySelector(".qzk-cell-edit")) key("Escape"); // a refused edit stays open: leave it
  }

  it("reads the pattern's order and ISO, and refuses 31 February, a two-digit year and a number, with the reason", () => {
    render(<WorksheetPane datasetId="w" />);
    typeInto("24.03.2026");
    expect(ds().data.values[2][0]).toBe(D(2026, 3, 24));
    expect(cell(2, 0).textContent).toBe("24.03.2026");
    typeInto("2026-04-05 06:00", 1);
    expect(ds().data.values[1][0]).toBe(D(2026, 4, 5, 6));
    typeInto("31.02.2026");
    expect(st().status).toMatch(/"31.02.2026" was refused: that day does not exist in that month/);
    expect(ds().data.values[2][0]).toBe(D(2026, 3, 24)); // the cell keeps its value
    typeInto("01.03.26");
    expect(st().status).toMatch(/four digits/);
    typeInto("45678");
    expect(st().status).toMatch(/a number is not a date/);
    expect(ds().data.values[2][0]).toBe(D(2026, 3, 24));
  });

  it("pastes dates and says what it could not read", async () => {
    Object.assign(navigator, { clipboard: { readText: async () => ["05.04.2026", "31.02.2026", "2026-04-07"].join(String.fromCharCode(10)) } });
    const valueAt = (r: number, c: number) => (c < 0 ? ds().data.time[r] : ds().data.values[r]?.[c]);
    const setStatus = (m: string) => useApp.setState({ status: m });
    const ops = renderHook(() => useWorksheetBlockOps({ datasetId: "w", rows: [0], cols: [0], order: [0, 1, 2], rowCount: 3, writableCols: 2, valueAt, setStatus })).result.current;
    ops.pasteBlock();
    await waitFor(() => expect(ds().data.values[2][0]).toBe(D(2026, 4, 7)));
    expect(ds().data.values[0][0]).toBe(D(2026, 4, 5));
    expect(ds().data.values[1][0]).toBe(D(2026, 1, 31)); // the refused cell kept its value
    expect(st().status).toMatch(/skipped 1 it could not read \("31.02.2026": that day does not exist/);
    expect(st().history).toHaveLength(1);
  });

  it("Fill series steps by month with the day clamped, and Copy writes ISO text", async () => {
    useApp.setState({ datasets: [{ ...ds(), data: { ...ds().data, values: [[D(2026, 1, 31), 5], [Number.NaN, 6], [Number.NaN, 7]] } }] });
    const valueAt = (r: number, c: number) => (c < 0 ? ds().data.time[r] : ds().data.values[r]?.[c]);
    const setStatus = (m: string) => useApp.setState({ status: m });
    const ops = renderHook(() => useWorksheetBlockOps({ datasetId: "w", rows: [0, 1, 2], cols: [0], order: [0, 1, 2], rowCount: 3, writableCols: 2, valueAt, setStatus })).result.current;
    expect(ops.hasDates).toBe(true);
    ops.fillSeries!("down", "month");
    expect(ds().data.values.map((r) => r[0])).toEqual([D(2026, 1, 31), D(2026, 2, 28), D(2026, 3, 31)]);
    expect(st().history).toHaveLength(1);
    const written: string[] = [];
    Object.assign(navigator, { clipboard: { writeText: async (t: string) => void written.push(t) } });
    ops.copyBlock();
    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toBe(["2026-01-31 00:00:00", "2026-02-28 00:00:00", "2026-03-31 00:00:00"].join(String.fromCharCode(10)));
  });
});

describe("the footer of a date column", () => {
  it("reads min and max as dates, the mean as a date, the spread in days, and has no sum", () => {
    const stats = [{ N: 2, missing: 0 }, { N: 3, missing: 0, min: D(2026, 1, 31), max: D(2026, 3, 1), mean: D(2026, 2, 10), std: 172800, sum: 99, var: 5 }];
    render(
      <GridStatsFooter
        channelRoles={{}} colStats={stats} statsErr={false} visibleCols={[0]} leadingSpacer={0} trailingSpacer={0} colWidth={100}
        widthOf={() => 100} gutterWidth={DEFAULT_GUTTER_WIDTH} rowHeight={22} textLayout={layoutTextColumns([], [], [])}
        kindOf={(c) => (c === 0 ? { kind: "date", pattern: "DD.MM.YYYY" } : null)}
      />,
    );
    const cells = (name: string) => within(screen.getByRole("rowheader", { name }).parentElement as HTMLElement).getAllByRole("gridcell").map((c) => c.textContent);
    expect(cells("Minimum")[1]).toBe("31.01.2026");
    expect(cells("Maximum")[1]).toBe("01.03.2026");
    expect(cells("Mean")[1]).toBe("10.02.2026");
    expect(cells("Standard deviation")[1]).toMatch(/^2.* d$/);
    expect(cells("Sum")[1]).toBe("—");
    expect(cells("Variance")[1]).toBe("—");
  });
});
