// The Statistical tests pickers that name a GROUP by a CSV text column, beyond Group by / Factor A / B (#1248):
// the survival Group by (log-rank), the seasonal Season column and the SPC Subgroup column. A plain CSV
//   time,event,meas + text columns grp (A x6, B x6) and season (p,q,r repeating)
// is run through the real panel; the request each picker sends is compared with a pandas groupby done on the
// same cells (`df.groupby("grp")[col].apply(list)`).

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "./StatsTestsPanel";

const { runMock } = vi.hoisted(() => ({ runMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fetchBookData: vi.fn(() => new Promise(() => {})),
}));

const GRP = ["A", "A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "B"];
const SEASON = GRP.map((_, i) => ["p", "q", "r"][i % 3]);
const TIME = [5, 6, 7, 8, 9, 10, 4, 6, 8, 10, 12, 14];
const EVENT = [1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1];
const MEAS = [10, 11, 10.5, 9.5, 10.2, 10.8, 12, 13, 12.5, 11.5, 12.2, 12.8];
const DS: Dataset = {
  id: "g2", name: "g2.csv",
  data: {
    time: TIME.map((_, i) => i + 1),
    values: TIME.map((t, i) => [t, EVENT[i], MEAS[i]]),
    labels: ["time", "event", "meas"], units: ["", "", ""], metadata: { text_columns: { grp: GRP, season: SEASON } },
  },
};

/** `df.groupby(col)`: level -> rows (file order). */
const groupby = (col: readonly string[]): number[][] => {
  const m = new Map<string, number[]>();
  col.forEach((l, i) => m.set(l, [...(m.get(l) ?? []), i]));
  return [...m.values()];
};

const options = (select: HTMLElement) => Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
const choose = (label: string, text: string) => {
  const select = screen.getByLabelText(label);
  const at = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === text);
  expect(at, `${label}: ${text}`).toBeTruthy();
  fireEvent.change(select, { target: { value: (at as HTMLOptionElement).value } });
};
const pickTest = (label: RegExp) => {
  const select = screen.getByLabelText("Test") as HTMLSelectElement;
  fireEvent.change(select, { target: { value: Array.from(select.options).find((o) => label.test(o.text))!.value } });
};
const run = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Run test" }));
  await screen.findByText(/stop after the request/); // the mocked run rejects: the panel shows it once the request was sent
  expect(runMock).toHaveBeenCalledTimes(1);
  return runMock.mock.calls[0]![0].body as Record<string, unknown>;
};

beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  runMock.mockRejectedValue(new Error("stop after the request"));
  useApp.setState({
    datasets: [DS], activeId: "g2", status: "", reports: [], openReportId: null,
    analysisResults: [], openAnalysisResultId: null, history: [], future: [],
  });
  useStatsTestsStore.setState({ open: true, request: null });
});

describe("text columns as the survival group, the season and the SPC subgroup", () => {
  it("log-rank Group by offers grp and sends pandas' groups", async () => {
    render(<StatsTestsPanel />);
    pickTest(/Log-rank/);
    expect(options(screen.getByLabelText("Group by"))).toEqual(expect.arrayContaining(["grp", "season"]));
    choose("Time", "time");
    choose("Event (0/1)", "event");
    choose("Group by", "grp");
    const body = (await run()) as { groups: { label: string; time: number[]; event: number[] }[] };
    const rows = groupby(GRP);
    expect(body.groups.map((g) => g.label)).toEqual(["A", "B"]);
    expect(body.groups.map((g) => g.time)).toEqual(rows.map((r) => r.map((i) => TIME[i])));
    expect(body.groups.map((g) => g.event)).toEqual(rows.map((r) => r.map((i) => EVENT[i])));
  });

  it("the seasonal Season column offers the text columns and groups rows by their text", async () => {
    render(<StatsTestsPanel />);
    pickTest(/Seasonal/);
    choose("Season from", "A column of season labels");
    expect(options(screen.getByLabelText("Season column"))).toEqual(expect.arrayContaining(["grp", "season"]));
    choose("Time (x)", "time");
    choose("Values (y)", "meas");
    choose("Season column", "season");
    const body = (await run()) as { season: number[]; y: number[] };
    expect(body.y).toEqual(MEAS);
    // Equal text, equal season code, and no other pairs: the partition is pandas' groupby on `season`.
    for (let i = 0; i < SEASON.length; i++) for (let j = 0; j < SEASON.length; j++) {
      expect(body.season[i] === body.season[j]).toBe(SEASON[i] === SEASON[j]);
    }
  });

  it("the SPC Subgroup column offers the text columns and subgroups by their text", async () => {
    render(<StatsTestsPanel />);
    pickTest(/Control chart/);
    choose("Chart", "X-bar and R (subgroups)");
    choose("Subgroups from", "a subgroup column");
    expect(options(screen.getByLabelText("Subgroup column"))).toEqual(expect.arrayContaining(["grp", "season"]));
    choose("Measurement", "meas");
    choose("Subgroup column", "grp");
    const body = (await run()) as { subgroups: number[][] };
    expect(body.subgroups).toEqual(groupby(GRP).map((r) => r.map((i) => MEAS[i])));
  });
});
