// A saved Fit Y by X result that picked CSV text columns reopens when those columns only MOVED on the live sheet
// (another text column was added before them): each is found again by its recorded NAME, an exact name first, else a
// unique case-insensitive match. A renamed, missing or ambiguous one declines. The reopened request is compared
// with the unmoved sheet's (same picks, new positions); the row selection of a results table follows the same names.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sanitizeAnalysisResults, type AnalysisResult } from "../../../lib/analysisResult";
import { statisticalResultRowSelection } from "../../../lib/statisticalResultSelection";
import type { Dataset } from "../../../lib/types";
import { useFitYByXStore } from "../../../store/fitYByX";
import { useApp } from "../../../store/useApp";
import { snapshotReopener } from "../analysisresults/useSnapshotReopen";
import { TEXT_GROUP_DS } from "../textGroupFixture";
import FitYByXPanel from "./FitYByXPanel";

const { anovaMock, recommendMock } = vi.hoisted(() => ({ anovaMock: vi.fn(), recommendMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsAnova: anovaMock,
  statsLevene: vi.fn().mockResolvedValue({ W: 0.1, p: 0.8, center: "median", n_groups: 2, method: "Brown-Forsythe" }),
  statsTukey: vi.fn().mockResolvedValue({ pairs: [], n_groups: 2, alpha: 0.05 }),
  statsRecommend: recommendMock,
}));

const cols = TEXT_GROUP_DS.data.metadata.text_columns as Record<string, unknown[]>;
const withText = (text: Record<string, unknown[]>): Dataset => ({ ...TEXT_GROUP_DS, data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: text } } });
const ROWS = cols.grp.length;
const filler = Array.from({ length: ROWS }, (_, i) => `f${i}`);

const pick = (name: string, label: string) => {
  const select = screen.getByRole("combobox", { name });
  const option = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === label);
  fireEvent.change(select, { target: { value: option!.getAttribute("value") } });
};

let saved: AnalysisResult;
beforeEach(async () => {
  vi.clearAllMocks();
  anovaMock.mockResolvedValue({ fStat: 40, df1: 1, df2: 10, pValue: 0.0001, reject: true });
  recommendMock.mockResolvedValue({ recommendation: "One-way ANOVA", endpoint: "/api/stats/anova", parametric: true, n_groups: 2, paired: false, checks: { alpha: 0.05, shapiro_p: [0.5, 0.6] }, reasons: [] });
  useApp.setState({ datasets: [TEXT_GROUP_DS], activeId: "tg", reports: [], analysisResults: [], status: "" });
  useFitYByXStore.setState({ open: true, request: null });
  render(<FitYByXPanel />);
  pick("Y (response)", "val");
  pick("X (factor)", "grp");
  pick("By (optional)", "sub");
  const save = await screen.findByRole("button", { name: "Save result" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  [saved] = sanitizeAnalysisResults(JSON.parse(JSON.stringify(useApp.getState().analysisResults)));
});

const reopened = (ds: Dataset) => {
  useFitYByXStore.setState({ request: null });
  const open = snapshotReopener(saved, ds, () => undefined);
  open?.();
  return { open, request: useFitYByXStore.getState().request };
};

describe("Fit Y by X reopens by the recorded text-column names", () => {
  it("the unmoved sheet reopens on its positions (the baseline)", () => {
    expect(reopened(TEXT_GROUP_DS).request).toMatchObject({ xCol: 2, yCol: 0, byCol: 3 });
  });

  it("columns moved behind another text column are found again by name, with the same picks", () => {
    const { request } = reopened(withText({ aaa: filler, grp: cols.grp, sub: cols.sub }));
    expect(request).toMatchObject({ xCol: 3, yCol: 0, byCol: 4 });
  });

  it("an exact name wins over a case-insensitive twin", () => {
    // The text columns sort as aaa, grp, GRP, sub: grp is at 3 now, with a case-insensitive twin right behind it.
    const { request } = reopened(withText({ aaa: filler, grp: cols.grp, GRP: filler, sub: cols.sub }));
    expect(request).toMatchObject({ xCol: 3, byCol: 5 });
  });

  it("a unique case-insensitive match is accepted", () => {
    expect(reopened(withText({ GRP: cols.grp, sub: cols.sub })).request).toMatchObject({ xCol: 2, byCol: 3 });
  });

  it.each([
    ["renamed", { zgrp: cols.grp, sub: cols.sub }],
    ["gone", { sub: cols.sub }],
    ["ambiguous (two case-insensitive matches, no exact one)", { GRP: cols.grp, Grp: filler, sub: cols.sub }],
  ])("%s: declines, never regroups by another column", (_n, text) => {
    const { open, request } = reopened(withText(text));
    expect(open).toBeNull();
    expect(request).toBeNull();
  });

  it("a real channel moved is never searched for among the text columns", () => {
    const ds = withText({ grp: cols.grp, sub: cols.sub });
    const swapped: Dataset = { ...ds, data: { ...ds.data, labels: ["val2", ...ds.data.labels.slice(1)] } };
    // "val" (the response) is a real channel held by position: its recorded index no longer carries the same label.
    const { request } = reopened(swapped);
    expect(request).toMatchObject({ xCol: 2, yCol: 0, byCol: 3 });
  });

  it("the results table's source-row selection follows the same names", () => {
    const table = saved.tables?.findIndex((t) => t.title === "Group summaries") ?? -1;
    expect(table).toBeGreaterThanOrEqual(0);
    const base = statisticalResultRowSelection(saved, TEXT_GROUP_DS, table, 0);
    const moved = statisticalResultRowSelection(saved, withText({ aaa: filler, grp: cols.grp, sub: cols.sub }), table, 0);
    expect(base).not.toBeNull();
    expect(moved?.rows).toEqual(base?.rows);
  });
});
