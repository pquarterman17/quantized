// A recommended "one-way ANOVA (+ Tukey HSD post-hoc)" must deliver the pairs it
// promises: the ANOVA table alone left the scientist without the one answer a
// 3-group comparison exists for (which groups differ).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import StatsChooserPanel from "./StatsChooserPanel";

const { recommendMock, runTestMock, tukeyMock, emitMock } = vi.hoisted(() => ({
  recommendMock: vi.fn(), runTestMock: vi.fn(), tukeyMock: vi.fn(), emitMock: vi.fn(),
}));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsRecommend: recommendMock,
  statsRunTest: runTestMock,
  statsTukey: tukeyMock,
  reportEmit: emitMock,
}));

const ds: Dataset = {
  id: "d1",
  name: "doses",
  data: {
    time: [1, 2, 3, 4],
    values: [[10, 12, 20], [11, 13, 21], [12, 12, 22], [13, 14, 23]],
    labels: ["ctrl", "low", "high"],
    units: ["", "", ""],
    metadata: {},
  },
};
const REC = {
  recommendation: "one-way ANOVA (+ Tukey HSD post-hoc)", endpoint: "/api/stats/anova", parametric: true, n_groups: 3,
  paired: false, checks: {}, reasons: ["normality not rejected for any group (Shapiro-Wilk)"],
};

beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  useApp.setState({ datasets: [ds], activeId: "d1", statsChooserOpen: true, reports: [], openReportId: null });
  recommendMock.mockResolvedValue(REC);
  runTestMock.mockResolvedValue({ fStat: 40, df1: 2, df2: 9, pValue: 1e-5 });
  emitMock.mockResolvedValue({ report: { title: "t", sections: [] } });
});

async function runAnova() {
  render(<StatsChooserPanel />);
  fireEvent.click(screen.getByText("low"));
  fireEvent.click(screen.getByText("high"));
  fireEvent.click(screen.getByRole("button", { name: "Which test?" }));
  fireEvent.click(await screen.findByRole("button", { name: /Run one-way ANOVA/ }));
}

describe("Stats chooser — ANOVA post-hoc", () => {
  it("shows the Tukey pairs by group name and sends them to the report", async () => {
    tukeyMock.mockResolvedValue({ pairs: [
      { i: 0, j: 1, diff: -1, p: 0.4, ciLow: -4, ciHigh: 2, significant: false },
      { i: 0, j: 2, diff: -10, p: 1e-5, ciLow: -13, ciHigh: -7, significant: true },
      { i: 1, j: 2, diff: -9, p: 2e-5, ciLow: -12, ciHigh: -6, significant: true },
    ] });
    await runAnova();
    await screen.findByText("Tukey HSD (all pairs)");
    expect(tukeyMock).toHaveBeenCalledWith([[10, 11, 12, 13], [12, 13, 12, 14], [20, 21, 22, 23]]);
    expect(screen.getAllByRole("row").some((r) => /ctrl.*high.*yes/.test(r.textContent ?? ""))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "→ Report" }));
    await waitFor(() => expect(emitMock).toHaveBeenCalled());
    const records = emitMock.mock.calls[0][0].records as { test: string }[];
    expect(records.map((r) => r.test)).toEqual([
      REC.recommendation, "Tukey HSD: ctrl − low", "Tukey HSD: ctrl − high", "Tukey HSD: low − high",
    ]);
  });

  it("says so when the post-hoc fails instead of silently omitting it", async () => {
    tukeyMock.mockRejectedValue(new Error("needs 2 observations per group"));
    await runAnova();
    await screen.findByText(/Tukey HSD did not run: needs 2 observations per group/);
    expect(screen.queryByText("Tukey HSD (all pairs)")).not.toBeInTheDocument();
  });

  it("does not run it for tests that are not an ANOVA", async () => {
    recommendMock.mockResolvedValue({ ...REC, recommendation: "Kruskal-Wallis H", endpoint: "/api/stats/kruskal" });
    render(<StatsChooserPanel />);
    fireEvent.click(screen.getByText("low"));
    fireEvent.click(screen.getByText("high"));
    fireEvent.click(screen.getByRole("button", { name: "Which test?" }));
    fireEvent.click(await screen.findByRole("button", { name: /Run Kruskal/ }));
    await waitFor(() => expect(runTestMock).toHaveBeenCalled());
    expect(tukeyMock).not.toHaveBeenCalled();
  });
});
