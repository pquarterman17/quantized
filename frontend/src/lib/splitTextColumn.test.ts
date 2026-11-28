// A recorded Split by a CSV text column replays by the column's NAME. The replay sheet below holds its text columns
// in another order (`aaa` sorts before `grp`), so the recorded NUMBER would split by `aaa`: replay must split by
// `grp`, and refuse when the sheet has no such column. Recorded through the real store action, replayed through
// the real transform runner and the repeat guard.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { GRP, TEXT_GROUP_DS, VAL } from "../components/workshops/textGroupFixture";
import { useApp } from "../store/useApp";
import { replayRefusal } from "./repeatGuards";
import { runTransform, transformParamsOf } from "./transformRun";
import type { Dataset } from "./types";

vi.mock("../store/toasts", () => ({ toast: vi.fn() }));

const AAA = GRP.map((_, i) => (i % 3 === 0 ? "p" : i % 3 === 1 ? "q" : "r"));
const REPLAY_DS: Dataset = {
  ...TEXT_GROUP_DS, id: "rp", name: "rp.csv",
  data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { aaa: AAA, grp: GRP } } },
};

beforeEach(() => {
  useApp.setState({
    datasets: [TEXT_GROUP_DS, REPLAY_DS], folders: [], expandedFolders: [], activeId: "tg", selectedIds: ["tg"],
    worksheetId: null, history: [], future: [], macroSteps: [], macroRecording: true,
  });
});

describe("Split by a text column records and replays by name", () => {
  it("records the column name, and replay follows the name onto a sheet with another column order", async () => {
    await useApp.getState().splitDatasetByColumn("tg", 2); // grp on the original sheet
    const step = useApp.getState().macroSteps.find((s) => s.kind === "transform");
    expect(step?.params).toMatchObject({ op: "split", col: 2, colName: "grp" });
    const p = transformParamsOf(step!.params as Record<string, unknown>);
    expect(p).toMatchObject({ op: "split", col: 2, colName: "grp" });

    const out = await runTransform(useApp.getState, p, "rp");
    // pandas: df.groupby("grp") -- A rows 0..5, B rows 6..11 -- NOT aaa's p/q/r.
    expect(out?.outputs.map((o) => o.key)).toEqual(["A", "B"]);
    const kids = useApp.getState().datasets.filter((d) => d.name.startsWith("rp.csv ("));
    expect(kids.map((k) => k.data.values.map((r) => r[0]))).toEqual([VAL.slice(0, 6), VAL.slice(6)]);
  });

  it("refuses when the replay sheet has no column of that name", async () => {
    const bare: Dataset = { ...REPLAY_DS, id: "nb", name: "nb.csv", data: { ...REPLAY_DS.data, metadata: { text_columns: { aaa: AAA } } } };
    useApp.setState({ datasets: [bare] });
    const p = { op: "split" as const, col: 3, colName: "grp", tolerance: null };
    await expect(runTransform(useApp.getState, p, "nb")).rejects.toThrow('no text column named "grp"');
    expect(replayRefusal(p, bare)).toContain('no column named "grp"');
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("a step recorded before names (no colName) replays by number as it did", () => {
    expect(replayRefusal({ op: "split", col: 0, tolerance: null }, REPLAY_DS)).toBeNull();
    expect(transformParamsOf({ op: "split", col: 0 })).toEqual({ op: "split", col: 0, tolerance: null });
  });
});
