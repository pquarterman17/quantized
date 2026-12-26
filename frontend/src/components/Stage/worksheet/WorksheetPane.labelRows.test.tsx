// Label rows (W5) through the real worksheet pane: the corner menu's "Label rows" submenu shows, hides and reorders the rows under
// the column names; a sheet nobody touched keeps exactly today's header; a comment or parameter is edited in place (one undo
// step); the choice is saved with the sheet and carried by a duplicate.

import { act, fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import type { Dataset } from "../../../lib/types";
import { setUserParam } from "../../../store/userParamActions";
import { useApp } from "../../../store/useApp";
import { clickMenuItem, allMenuLabels } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "Labels",
  data: { time: [0, 1], values: [[10, 20], [30, 40]], labels: ["A", "B"], units: ["K", "T"], metadata: {} },
  columnProps: { 0: { comment: "first column" } },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const head = () => document.querySelector<HTMLElement>(".qzk-grid-header")!;
const lines = (col: number) => [...head().querySelector<HTMLElement>(`[data-col="${col}"]`)!.querySelectorAll(".comment")].map((e) => e.textContent);
const corner = () => head().firstElementChild as HTMLElement;
const openLabelMenu = () => fireEvent.contextMenu(corner(), { clientX: 5, clientY: 5 });

/** The sheet with its parameters (Temperature in both columns, Sample in A) and `extra` set on it, with an empty history. */
function load(extra: Partial<Dataset> = {}): void {
  useApp.setState({ datasets: [{ ...sheet(), ...extra }], activeId: "w", worksheetId: null, history: [], future: [], status: "", selectedIds: [], selection: null });
  setUserParam("w", "Temperature", 0, "300");
  setUserParam("w", "Temperature", 1, "400");
  setUserParam("w", "Sample", 0, "S1");
  useApp.setState({ history: [], future: [] });
}
const toggle = (name: string) => clickMenuItem(new RegExp(`^${name}✓?$`));

beforeEach(() => load());

describe("label rows", () => {
  it("shows today's header by default: the comment and each parameter where a column has a value", () => {
    render(<WorksheetPane datasetId="w" />);
    expect(lines(0)).toEqual(["first column", "Temperature: 300", "Sample: S1"]);
    expect(lines(1)).toEqual(["Temperature: 400"]);
    expect(ds().labelRows).toBeUndefined();
  });

  it("hides a row from the submenu, in every column, as one undo step; Default rows brings the old header back", () => {
    render(<WorksheetPane datasetId="w" />);
    const before = head().innerHTML;
    openLabelMenu();
    expect(allMenuLabels()).toEqual(expect.arrayContaining(["Long name✓", "Units✓", "Comments✓", "Temperature✓", "Sample✓", "Default rows"]));
    toggle("Temperature");
    expect(lines(0)).toEqual(["first column", "Sample: S1"]);
    expect(lines(1)).toEqual([" ", " "]); // a row with a value anywhere is drawn in every column: the rows line up
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(head().innerHTML).toBe(before);
    act(() => st().redo());
    openLabelMenu();
    clickMenuItem("Default rows");
    expect(ds().labelRows).toBeUndefined();
    expect(head().innerHTML).toBe(before);
  });

  it("hides the long name and the units without moving the other rows", () => {
    render(<WorksheetPane datasetId="w" />);
    openLabelMenu();
    toggle("Units");
    expect(head().querySelector('[data-col="0"]')!.textContent).not.toContain("K");
    expect(head().querySelector('[data-col="0"]')!.textContent).toContain("A");
    openLabelMenu();
    toggle("Long name");
    expect(head().querySelector('[data-col="0"]')!.textContent).not.toContain("first columnA");
    expect(ds().labelRows).toEqual(["comments", "param:Temperature", "param:Sample"]);
  });

  it("reorders the line rows from the Order submenu", () => {
    render(<WorksheetPane datasetId="w" />);
    openLabelMenu();
    toggle("Comments");
    openLabelMenu();
    toggle("Comments"); // shown again, last
    expect(ds().labelRows).toEqual(["longName", "units", "param:Temperature", "param:Sample", "comments"]);
    openLabelMenu();
    const subs = () => [...document.querySelectorAll<HTMLElement>(".qzk-ctx-subwrap")];
    fireEvent.click(subs().find((w) => w.textContent?.startsWith("Label rows"))!.querySelector("button")!);
    // the Order submenu has one entry per line row, each opening "Move up" / "Move down"
    fireEvent.click(subs().find((w) => w.textContent?.startsWith("Comments") && w.querySelector("button")!.getAttribute("aria-checked") !== "true" && !w.textContent.startsWith("Label"))!.querySelector("button")!);
    clickMenuItem("Move up");
    expect(ds().labelRows).toEqual(["longName", "units", "param:Temperature", "comments", "param:Sample"]);
    expect(lines(0)).toEqual(["Temperature: 300", "first column", "Sample: S1"]);
  });

  it("edits a parameter in place: double-click, type, Enter, one undo step", () => {
    load({ labelRows: ["longName", "units", "comments", "param:Temperature"] });
    render(<WorksheetPane datasetId="w" />);
    const line = head().querySelector<HTMLElement>('[data-col="0"] [data-label-row="param:Temperature"]')!;
    fireEvent.doubleClick(line);
    expect(document.querySelector(".qzk-header-editor")).toBeNull(); // the header editor does not open
    const input = head().querySelector<HTMLInputElement>('input[aria-label^="Temperature"]')!;
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "350" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(lines(0)).toContain("Temperature: 350");
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(lines(0)).toContain("Temperature: 300");
  });

  it("Escape leaves a value as it was; editing the comment row writes the comment", () => {
    load({ labelRows: ["comments"] });
    render(<WorksheetPane datasetId="w" />);
    fireEvent.doubleClick(head().querySelector<HTMLElement>('[data-col="0"] [data-label-row="comments"]')!);
    let input = head().querySelector<HTMLInputElement>("input")!;
    fireEvent.change(input, { target: { value: "typed" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(ds().columnProps?.[0]?.comment).toBe("first column");
    fireEvent.doubleClick(head().querySelector<HTMLElement>('[data-col="0"] [data-label-row="comments"]')!);
    input = head().querySelector<HTMLInputElement>("input")!;
    fireEvent.change(input, { target: { value: "typed" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(ds().columnProps?.[0]?.comment).toBe("typed");
  });

  it("is saved with the sheet and validated when read", () => {
    load({ labelRows: ["comments", "param:Gone", "bogus", "comments"] });
    const saved = JSON.parse(serializeWorkspace({ datasets: st().datasets }));
    expect(saved.datasets[0].labelRows).toEqual(["comments", "param:Gone", "bogus", "comments"]);
    const back = parseWorkspaceDataset(saved.datasets[0], 0);
    render(<WorksheetPane datasetId="w" />); // the live sheet reads the same list: unknown, vanished and repeated keys are dropped
    expect(lines(0)).toEqual(["first column"]);
    expect(back.labelRows).toEqual(["comments", "param:Gone", "bogus", "comments"]); // kept as written, judged where it is read
  });

  it("a row nobody has a value in takes no room", () => {
    load({ columnProps: undefined, labelRows: ["comments", "param:Temperature"] });
    render(<WorksheetPane datasetId="w" />);
    expect(lines(0)).toEqual(["Temperature: 300"]);
  });

  it("F(x): the kept formula is its own row in a customised header, and the default header still shows it first in the Comments row", () => {
    load({ colFormulas: { 1: { expr: "A * 2", mode: "auto" } } });
    render(<WorksheetPane datasetId="w" />);
    expect(lines(1)).toEqual(["ƒ = A * 2 · automatic", "Temperature: 400"]);
    openLabelMenu();
    toggle("Temperature");
    expect(ds().labelRows).toEqual(["longName", "units", "fx", "comments", "param:Sample"]);
    expect(lines(1)).toEqual(["ƒ = A * 2 · automatic", " ", " "]); // comments and Sample are empty here, drawn blank so the rows line up
    expect(lines(0)).toEqual([" ", "first column", "Sample: S1"]);
  });

  it("a protected sheet can change which rows show, but refuses to edit a value in place", () => {
    load({ labelRows: ["longName", "param:Temperature"] });
    useApp.setState((x) => ({ datasets: x.datasets.map((d) => ({ ...d, protectedSheet: true })) }));
    render(<WorksheetPane datasetId="w" />);
    fireEvent.doubleClick(head().querySelector<HTMLElement>('[data-col="0"] [data-label-row="param:Temperature"]')!);
    expect(head().querySelector("input")).toBeNull();
    openLabelMenu();
    toggle("Sample");
    expect(ds().labelRows).toEqual(["longName", "param:Temperature", "param:Sample"]);
  });
});
