// A sheet made from another keeps what its date column means: Duplicate and Extract rows carry the format (without it
// the new sheet shows seconds since 1970), and a copy's Format change does not reach back into the source. The other
// places that build a sheet from another (a split, a reimport) are listed in the PR text with what each does.

import { beforeEach, describe, expect, it } from "vitest";

import { timeFormatsOf } from "../../../lib/columnTimeCarry";
import { makeEpoch } from "../../../lib/formulaCalendar";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { setColumnFormat } from "../../../store/worksheetColumns";
import { planExtract } from "./extractRows";
import { commitExtract } from "./extractRowsCommit";

const FORMAT = { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } as const;
const SRC: Dataset = {
  id: "src",
  name: "log.csv",
  data: { time: [1, 2, 3], values: [[makeEpoch(2026, 3, 1), 5], [makeEpoch(2026, 3, 2), 6], [makeEpoch(2026, 3, 3), 7]], labels: ["Day", "N"], units: ["", ""], metadata: {} },
  columnProps: { 0: { format: FORMAT, comment: "when" }, 1: { format: { kind: "decimal", digits: 2 } } },
};
const st = () => useApp.getState();

beforeEach(() => {
  useApp.setState({ datasets: [SRC], activeId: "src", worksheetId: null, stageTab: "plot", staleDatasets: [], staleFits: [], history: [], future: [], status: "", analysisResults: [] });
});

describe("date formats follow a sheet made from another", () => {
  it("timeFormatsOf keeps only the date, time, month and weekday formats", () => {
    expect(timeFormatsOf(SRC)).toEqual({ columnProps: { 0: { format: FORMAT } } });
    expect(timeFormatsOf({})).toEqual({});
  });

  it("Extract rows: the subset shows dates, not seconds", () => {
    const plan = planExtract(SRC.data, [0, 2])!;
    expect(commitExtract(SRC, plan, () => undefined)).toBeNull();
    const child = st().datasets.find((d) => d.id !== "src")!;
    expect(child.columnProps).toEqual({ 0: { format: FORMAT } });
    expect(st().datasets.find((d) => d.id === "src")!.columnProps).toEqual(SRC.columnProps);
  });

  it("Duplicate: the copy keeps the format, and changing it does not touch the source", async () => {
    await st().duplicateDataset("src");
    const copy = st().datasets.find((d) => d.id !== "src")!;
    expect(copy.columnProps?.[0]?.format).toEqual(FORMAT);
    setColumnFormat(copy.id, [0], { ...FORMAT, pattern: "YYYY" });
    expect(st().datasets.find((d) => d.id === copy.id)!.columnProps?.[0]?.format?.pattern).toBe("YYYY");
    expect(st().datasets.find((d) => d.id === "src")!.columnProps?.[0]?.format).toEqual(FORMAT);
  });
});
