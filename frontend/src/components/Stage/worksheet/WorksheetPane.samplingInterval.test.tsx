// Sampling interval of the X column (audit rows C64, W6), through the real header menu and dialog: the X values are WRITTEN from
// first X + step x row, the property is saved with `columnProps`, and it follows row edits, extract and duplicate; a sort or a typed
// X value drops it with the reason.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import ParamDialog from "../../overlays/ParamDialog";
import { cloneDatasetFields } from "../../../store/cloneDatasetFields";
import { cleanInterval, intervalOfSlice } from "../../../lib/samplingInterval";
import type { Dataset } from "../../../lib/types";
import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import { commitExtract } from "./extractRowsCommit";
import { planExtract } from "./extractRows";
import WorksheetPane from "./WorksheetPane";

const sheet = (named = false): Dataset => ({
  id: "w", name: "Scan",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[10, 60], [20, 50], [30, 40], [40, 30], [50, 20], [60, 10]], labels: ["A", "B"], units: ["", ""], metadata: named ? { x_column_name: "T" } : {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "w")!;
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;
beforeEach(() => { useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" }); });

async function setThroughDialog(col: number, first: string, step: string, extra: Record<string, string> = {}) {
  fireEvent.contextMenu(header(col));
  clickMenuItem(/^Set sampling interval…/);
  await screen.findByRole("dialog");
  fireEvent.change(screen.getByLabelText("First X"), { target: { value: first } });
  fireEvent.change(screen.getByLabelText("Step"), { target: { value: step } });
  for (const [label, v] of Object.entries(extra)) fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
  fireEvent.click(screen.getByRole("button", { name: "Set" }));
}

describe("Set sampling interval…", () => {
  it("writes the X column from first X + step x row, with its unit and name, in one undo step, and the header says so", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await setThroughDialog(-1, "0.5", "0.25", { Unit: "s", Name: "Time" });
    await waitFor(() => expect(ds().data.time).toEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75]));
    expect(ds().columnProps?.[-1]?.interval).toEqual({ x0: 0.5, dx: 0.25, unit: "s", name: "Time" });
    expect(ds().data.metadata.x_column_unit).toBe("s");
    expect(ds().data.metadata.x_column_name).toBe("Time");
    expect(st().history).toHaveLength(1);
    expect(header(-1).textContent).toContain("Δ0.25");
    st().undo();
    expect(ds().data.time).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ds().columnProps?.[-1]).toBeUndefined();
  });

  it("a column of a sheet that HAS an X column says it does not replace it, and changes nothing", async () => {
    useApp.setState({ datasets: [sheet(true)] });
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    fireEvent.contextMenu(header(0));
    clickMenuItem(/^Set sampling interval…/);
    await waitFor(() => expect(st().status).toMatch(/has an X column/));
    expect(ds().data.time).toEqual([0, 1, 2, 3, 4, 5]);
    expect(st().history).toHaveLength(0);
  });

  it("a zero step is refused with the reason", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await setThroughDialog(-1, "1", "0");
    await waitFor(() => expect(st().status).toMatch(/step cannot be zero/));
    expect(ds().columnProps).toBeUndefined();
  });
});

describe("the interval follows the sheet", () => {
  const set = async () => { const m = await import("../../../store/samplingInterval"); m.setSamplingInterval("w", { x0: 10, dx: 2 }); return m; };

  it("rows inserted or deleted at the top write it again over the new rows: the first X stays", async () => {
    await set();
    st().insertRows("w", 0, 2);
    expect(ds().data.time).toEqual([10, 12, 14, 16, 18, 20, 22, 24]);
    st().deleteRows("w", [0, 1, 2]);
    expect(ds().data.time).toEqual([10, 12, 14, 16, 18]);
    expect(ds().columnProps?.[-1]?.interval?.x0).toBe(10);
  });

  it("a sort drops it (a sorted sheet has no sampling order), keeps the sorted X and says why", async () => {
    await set();
    const { sortWorksheetRowsBy } = await import("../../../store/sortRows");
    sortWorksheetRowsBy("w", [{ col: 0, dir: -1 }]);
    expect(ds().data.time).toEqual([20, 18, 16, 14, 12, 10]);
    expect(ds().columnProps?.[-1]?.interval).toBeUndefined();
    await Promise.resolve();
    expect(st().status).toMatch(/sorted worksheet has no sampling order/);
  });

  it("a typed X value drops it", async () => {
    await set();
    st().setCellValue("w", 2, -1, 99);
    expect(ds().columnProps?.[-1]?.interval).toBeUndefined();
    expect(ds().data.time[2]).toBe(99);
    await Promise.resolve();
    expect(st().status).toMatch(/holds other values now/);
  });

  it("X values that came from elsewhere are never overwritten, whatever the row count", async () => {
    await set();
    const reread = [1.5, 2.5, 7, 8]; // a re-import of the file with fewer rows
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, time: reread, values: d.data.values.slice(0, 4) } })) }));
    expect(ds().data.time).toEqual(reread);
    expect(ds().columnProps?.[-1]?.interval).toBeUndefined();
    const bad = { ...sheet(), id: "late", columnProps: { [-1]: { interval: { x0: 10, dx: 2 } } } }; // opened with an X that no longer fits
    useApp.setState((s) => ({ datasets: [...s.datasets, bad] }));
    const late = st().datasets.find((d) => d.id === "late")!;
    expect(late.data.time).toEqual([0, 1, 2, 3, 4, 5]);
    expect(late.columnProps?.[-1]?.interval).toBeUndefined();
  });

  it("a computed column that reads X follows the new X, also after rows were deleted", async () => {
    st().addFormula("w", "twice", "x * 2");
    await set();
    expect(ds().data.values.map((r) => r[2])).toEqual([20, 24, 28, 32, 36, 40]);
    st().deleteRows("w", [0]);
    expect(ds().data.values.map((r) => r[2])).toEqual([20, 24, 28, 32, 36]);
  });

  it("an X column of dates is refused", async () => {
    useApp.setState({ datasets: [{ ...sheet(), data: { ...sheet().data, metadata: { time_is_datetime: true } } }] });
    const m = await import("../../../store/samplingInterval");
    expect(m.setSamplingInterval("w", { x0: 0, dx: 1 })).toBe(false);
    expect(st().status).toMatch(/holds dates or times/);
    expect(ds().data.time).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("Duplicate keeps it; Extract of rows from the middle moves the first X", async () => {
    await set();
    expect(cloneDatasetFields(ds(), "c", "copy").columnProps?.[-1]?.interval).toEqual({ x0: 10, dx: 2 });
    const plan = planExtract(ds().data, [2, 3, 4])!;
    expect(commitExtract(ds(), plan, () => undefined)).toBeNull();
    const child = st().datasets.find((d) => d.id !== "w")!;
    expect(child.data.time).toEqual([14, 16, 18]);
    expect(child.columnProps?.[-1]?.interval).toEqual({ x0: 14, dx: 2 });
  });
});

describe("saving", () => {
  it("is saved with the sheet and reopened; a bad record is dropped on read", async () => {
    const m = await import("../../../store/samplingInterval");
    m.setSamplingInterval("w", { x0: 10, dx: 2, unit: "s" });
    const text = serializeWorkspace({ ...st(), plotWindows: st().windowsForSave() });
    const saved = JSON.parse(text) as { version: number; datasets: Record<string, unknown>[] };
    const back = parseWorkspaceDataset(saved.datasets[0], 0);
    expect(back.columnProps?.[-1]?.interval).toEqual({ x0: 10, dx: 2, unit: "s" });
    expect(back.data.time).toEqual([10, 12, 14, 16, 18, 20]); // the X is stored: v0.46.0 reads the same numbers and drops only the note
    expect(saved.version).toBeLessThan(11); // nothing here needs the v11 step
    expect(cleanInterval({ x0: 1, dx: 0 })).toBeUndefined();
    expect(cleanInterval({ x0: "1", dx: 1 })).toBeUndefined();
    expect(intervalOfSlice([1, 2, 4])).toBeUndefined();
  });
});
