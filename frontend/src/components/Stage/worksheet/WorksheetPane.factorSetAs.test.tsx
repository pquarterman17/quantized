// Set As > Group / Subject (Origin's factor designations, W8) through the real header menu of the worksheet
// pane: the choice is one undo step, the header badge says so, no reader plots the column as a series, and the
// file survives a save and a reopen.

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { originHiddenChannels } from "../../../lib/errorbars";
import { selectionRoles } from "../../../lib/plotSetup";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "Trial",
  data: {
    time: [1, 2, 3],
    values: [[10, 1, 5], [20, 2, 6], [30, 1, 7]],
    labels: ["Resp", "Arm", "Who"],
    units: ["", "", ""],
    metadata: {},
  },
});

const st = () => useApp.getState();
const ds = () => st().datasets[0];
const pick = async (col: number, label: string, expected: Record<number, string>) => {
  fireEvent.contextMenu(header(col));
  clickMenuItem(label);
  await waitFor(() => expect(ds().columnDesignations).toEqual(expected)); // the setter loads lazily
};
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

describe("Set As Group and Subject from the column menu", () => {
  it("offers both, sets them in one undo step and labels the header", async () => {
    render(<WorksheetPane datasetId="w" />);
    await pick(1, "Group", { 1: "group" });
    expect(st().history).toHaveLength(1);
    expect(header(1).textContent).toContain("Group");
    await pick(2, "Subject", { 1: "group", 2: "subject" });
    expect(header(2).textContent).toContain("Subject");
    act(() => st().undo());
    expect(ds().columnDesignations).toEqual({ 1: "group" });
    act(() => st().undo());
    expect(ds().columnDesignations).toBeUndefined();
  });

  it("the column is never a plotted series, for plot setup or selection plot", async () => {
    render(<WorksheetPane datasetId="w" />);
    await pick(1, "Group", { 1: "group" });
    expect(originHiddenChannels(ds().data, ds().columnDesignations)).toContain(1);
    const roles = selectionRoles(ds(), { xKey: null, yKeys: null, pointLabels: null }, [0, 1, 2], "replace");
    expect(roles[1]).toBeUndefined();
    expect(roles[0]).toBe("y");
    expect(roles[2]).toBe("y");
  });

  it("is saved in the workspace and read back", async () => {
    render(<WorksheetPane datasetId="w" />);
    await pick(1, "Group", { 1: "group" });
    const back = parseWorkspace(serializeWorkspace({ datasets: st().datasets }));
    expect(back.datasets?.[0]?.columnDesignations).toEqual({ 1: "group" });
  });
});
