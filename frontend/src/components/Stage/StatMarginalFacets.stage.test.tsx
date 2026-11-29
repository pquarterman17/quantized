// Plan item 20 through the real toolbar: on a plain CSV whose group names sit in text columns, the
// Marginal mode's "split by" and "facet by" offer them, one marginal plot is drawn per facet level,
// and the request names the levels. The numbers are the wire fixture's (statMarginalFacets.test.ts).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsMarginal } from "../../lib/api/statsDist2";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_marginal_facets.json"), "utf-8")) as any;
const T = FIX.table as { labels: string[]; rows: number[][]; text_columns: Record<string, string[]> };
const DS: Dataset = {
  id: "tx", name: "text.csv",
  data: { time: T.rows.map((_, i) => i), values: T.rows, labels: T.labels, units: T.labels.map(() => ""), metadata: { text_columns: T.text_columns } },
};
const combo = (name: string) => screen.getByRole("combobox", { name });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  const panels = FIX.cases.marginalFacets.panels;
  vi.mocked(statsMarginal).mockImplementation((async (x: number[]) => {
    const hit = [FIX.cases.textSplit, ...panels].find((c: any) => JSON.stringify(c.route.x) === JSON.stringify(x));
    if (!hit) throw new Error("no fixture response");
    return hit.response;
  }) as never);
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "tx", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "marginal", marginal: "histogram" },
    history: [], future: [],
  });
});

describe("marginal plot on a text-column CSV, through the toolbar", () => {
  it("splits by a text column and draws one marginal plot per text-column facet level", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    const opts = (n: string) => Array.from(combo(n).querySelectorAll("option")).map((o) => o.textContent);
    await userEvent.selectOptions(combo("x"), "field");
    expect(opts("split by")).toEqual(["(none)", "grp", "site"]);
    await userEvent.selectOptions(combo("split by"), "grp");
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.at(-1)![4]).toMatchObject({ group_labels: ["A", "B", "C"] }));
    await userEvent.selectOptions(combo("facet by"), "site");
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(2));
    expect(screen.getByText("north")).toBeInTheDocument();
    expect(screen.getByText("south")).toBeInTheDocument();
    const posted = vi.mocked(statsMarginal).mock.calls.map((c) => c[0]);
    for (const p of FIX.cases.marginalFacets.panels) expect(posted).toContainEqual(p.route.x); // each level's own rows
  });
});
