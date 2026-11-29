// Template Apply (pass 20, U5): the panel said "s1.csv - ready" for a recipe whose text Split names a column
// ("grp") that sheet does not have, then the run refused. The panel's preflight and the run now ask ONE predicate
// (lib/splitTextColumn.splitColumnRefusal), so the panel shows the run's reason in place of "ready".

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadTemplates } from "../../../lib/template";
import { runTransform } from "../../../lib/transformRun";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { GRP, TEXT_GROUP_DS } from "../textGroupFixture";
import TemplatesSection from "./TemplatesSection";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));

const AAA = GRP.map((_, i) => (i % 3 === 0 ? "p" : i % 3 === 1 ? "q" : "r"));
// s1: the same shape with no `grp` text column; sw: the same names in another order.
const S1: Dataset = { ...TEXT_GROUP_DS, id: "s1", name: "s1.csv", data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { aaa: AAA } } } };
const SW: Dataset = { ...TEXT_GROUP_DS, id: "sw", name: "sw.csv", data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { aaa: AAA, grp: GRP } } } };

beforeEach(() => {
  localStorage.clear();
  useApp.setState({
    datasets: [TEXT_GROUP_DS], folders: [], expandedFolders: [], activeId: "tg", selectedIds: ["tg"], worksheetId: null,
    history: [], future: [], macroSteps: [], macroRecording: true, pipelineRunning: false, pipelineOpen: true,
  });
});

async function openApply() {
  await useApp.getState().splitDatasetByColumn("tg", 2); // records a Split by `grp`
  useApp.setState({ macroRecording: false, datasets: [TEXT_GROUP_DS, SW, S1], activeId: "tg", selectedIds: ["tg"] });
  render(<TemplatesSection />);
  fireEvent.change(screen.getByRole("textbox", { name: "Template name" }), { target: { value: "tsplit" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(loadTemplates()).toHaveLength(1));
  fireEvent.change(screen.getByRole("combobox", { name: "Saved template" }), { target: { value: "tsplit" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply…" }));
  return screen.getByRole("region", { name: "Apply recipe tsplit" });
}

describe("Template Apply, a text Split by name", () => {
  it("shows the refusal, not 'ready', for a sheet without the column, and keeps Apply off", async () => {
    const region = await openApply();
    fireEvent.click(within(region).getByRole("checkbox", { name: "tg.csv" })); // untick the recording sheet
    fireEvent.click(within(region).getByRole("checkbox", { name: "s1.csv" }));
    const group = within(region).getByRole("group", { name: "Preflight s1.csv" });
    expect(group).toHaveTextContent("s1.csv — refused");
    expect(group).not.toHaveTextContent("ready");
    expect(within(group).getByRole("list", { name: "Issues for s1.csv" })).toHaveTextContent('"s1.csv" has no text column named "grp"');
    expect(within(region).getByRole("button", { name: "Apply to 0 datasets" })).toBeDisabled();
    // The run refuses with the very same words.
    await expect(runTransform(useApp.getState, { op: "split", col: 2, colName: "grp", tolerance: null }, "s1")).rejects.toThrow(
      '"s1.csv" has no text column named "grp"',
    );
  });

  it("stays ready on the recording sheet and on one with the same names in another order", async () => {
    const region = await openApply();
    fireEvent.click(within(region).getByRole("checkbox", { name: "sw.csv" }));
    expect(within(region).getByRole("group", { name: "Preflight tg.csv" })).toHaveTextContent("tg.csv — ready");
    expect(within(region).getByRole("group", { name: "Preflight sw.csv" })).toHaveTextContent("sw.csv — ready");
  });
});
