// Plan item 20 through the real toolbar: the marginal plot's "color" and "size" pickers mark the columns that
// are levels (a text column, or a numeric one the user typed nominal), and a numeric column typed nominal
// through `channelTypes` posts its distinct values as LEVELS (names + ids), not as a gradient.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsMarginal } from "../../lib/api/statsDist2";
import { statLevelColumn } from "../../lib/glyphs";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));

// any well-formed marginal answer: what is pinned is the request, not the drawing
const here = dirname(fileURLToPath(import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ANSWER = (JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_color_levels.json"), "utf-8")) as any).cases.colorLevels.response;

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

// columns: y, x, dose (10 / 20 / 40 cycling), plain (1..12: discrete-looking but never typed)
const DOSE = [10, 20, 40];
const rows = Array.from({ length: 12 }, (_, i) => [1 + i * 0.7 + (i % 3), 2 + i * 0.4, DOSE[i % 3], i + 1]);
const DS: Dataset = {
  id: "ov", name: "dose.csv", channelTypes: { 2: "nominal" },
  data: { time: rows.map((_, i) => i), values: rows, labels: ["y", "x", "dose", "plain"], units: ["", "", "", ""], metadata: {} },
};
const combo = (name: string) => screen.getByRole("combobox", { name });
const optionNames = (name: string) => [...combo(name).querySelectorAll("option")].map((o) => o.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsMarginal).mockImplementation((async () => ANSWER) as never);
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "ov", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "marginal", marginal: "histogram" },
    history: [], future: [],
  });
});

describe("a numeric column typed nominal, through the marginal toolbar", () => {
  it("marks only the level columns in the color and size pickers", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    for (const picker of ["color", "size"]) {
      expect(optionNames(picker)).toEqual(["(none)", "y", "x", `dose ${statLevelColumn}`, "plain"]);
    }
  });

  it("colour by it posts level names and ids; an untyped discrete column stays a magnitude", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    await userEvent.selectOptions(combo("x"), "x");
    await userEvent.selectOptions(combo("color"), `dose ${statLevelColumn}`);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.at(-1)![4]).toMatchObject({ color_label: "dose" }));
    const enc = vi.mocked(statsMarginal).mock.calls.at(-1)![4]!;
    expect(enc.color_levels).toEqual(["10", "20", "40"]);
    expect(enc.color).toEqual(rows.map((r) => DOSE.indexOf(r[2]))); // independent: index into the sorted distinct values
    await userEvent.selectOptions(combo("color"), "plain");
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.at(-1)![4]!.color_levels).toBeUndefined());
    expect(vi.mocked(statsMarginal).mock.calls.at(-1)![4]!.color).toEqual(rows.map((r) => r[3]));
  });
});
