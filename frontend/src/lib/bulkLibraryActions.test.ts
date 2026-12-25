// The file name of a Library export: one dataset's own name, several datasets' count.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../store/useApp";
import { exportSelection } from "./bulkLibraryActions";

const exported = vi.hoisted(() => [] as string[]);
vi.mock("../components/Library/folderOps", () => ({ exportDatasets: (_ids: string[], file: string) => void exported.push(file) }));

const ds = (id: string, name: string) => ({ id, name, data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } });

beforeEach(() => {
  exported.length = 0;
  useApp.setState({ datasets: [ds("a", "Fe film/scan 4.2K.dat"), ds("b", "MH at 4.2"), ds("c", ".csv")] });
});

describe("exportSelection", () => {
  it.each([
    [["a"], "Fe_film_scan_4.2K.csv"],
    [["b"], "MH_at_4.2.csv"],
    [["c"], "selection-1.csv"],
    [["a", "b"], "selection-2.csv"],
  ])("%j saves %s", async (ids, file) => {
    exportSelection(ids);
    await vi.waitFor(() => expect(exported).toEqual([file]));
  });
});
