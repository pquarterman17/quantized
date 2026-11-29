// Plan item 20 through the real toolbar: on a CSV whose group names sit in a text column, the marginal
// plot's "color" picker offers it and sends its LEVELS (names + ids), not codes read as magnitudes.
// The numbers are the wire fixture's (statColorLevels.test.ts).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statLevelColumn } from "../../lib/glyphs";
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
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_color_levels.json"), "utf-8")) as any;
const T = FIX.table as { labels: string[]; rows: number[][]; text_columns: Record<string, string[]> };
const DS: Dataset = {
  id: "tx", name: "text.csv",
  data: { time: T.rows.map((_, i) => i), values: T.rows, labels: T.labels, units: T.labels.map(() => ""), metadata: { text_columns: T.text_columns } },
};
const combo = (name: string) => screen.getByRole("combobox", { name });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsMarginal).mockImplementation((async () => FIX.cases.colorLevels.response) as never);
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "tx", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "marginal", marginal: "histogram" },
    history: [], future: [],
  });
});

describe("marginal colour by a text column, through the toolbar", () => {
  it("picking the text column in 'color' posts level names and ids", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    await userEvent.selectOptions(combo("x"), "field");
    await userEvent.selectOptions(combo("color"), `grp ${statLevelColumn}`);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.at(-1)![4]).toMatchObject({ color_levels: ["A", "B", "C"], color_label: "grp" }));
    const enc = vi.mocked(statsMarginal).mock.calls.at(-1)![4]!;
    expect(enc.color).toEqual(FIX.cases.colorLevels.route.color);
  });
});
