// A packed project opened without its folder keeps its source links on re-save.

import { describe, expect, it } from "vitest";

import { mergeWorkspace } from "./workspaceMerge";
import { parseWorkspace, serializeWorkspace, WORKSPACE_FORMAT } from "./workspace";

const link = { kind: "bundle", path: "sources/a.dat", checksum: "sha256:ab", packedFrom: "/lab/a.dat" };
const data = { time: [1], values: [[2]], labels: ["y"], units: [""], metadata: {} };
const doc = JSON.stringify({
  format: WORKSPACE_FORMAT,
  version: 4,
  datasets: [{ id: "d1", name: "a", data, source: link, workbookId: "w1" }],
  workbooks: [{ id: "w1", name: "wb", source: link }],
});

describe("an unresolved bundle source", () => {
  it("is written back, never used as a path", () => {
    const ws = parseWorkspace(doc);
    expect(ws.datasets[0].source).toBeUndefined();
    const saved = JSON.parse(serializeWorkspace(ws));
    expect(saved.datasets[0].source).toEqual(link);
    expect(saved.workbooks[0].source).toEqual(link);
    expect(saved.datasets[0]).not.toHaveProperty("heldSource");
  });

  it("resolves when the saved copy is opened from its folder", () => {
    const again = parseWorkspace(serializeWorkspace(parseWorkspace(doc)), undefined, { projectDir: "/proj" });
    expect(again.datasets[0].source?.path).toBe("/proj/sources/a.dat");
  });

  it("is not kept when the entry is unsafe", () => {
    const bad = doc.replaceAll("sources/a.dat", "../a.dat");
    expect(JSON.parse(serializeWorkspace(parseWorkspace(bad))).datasets[0].source).toBeUndefined();
  });

  it("does not follow an appended dataset into another project", () => {
    let n = 0;
    const merged = mergeWorkspace([], parseWorkspace(doc), () => `n${n++}`, new Set(), () => `w${n++}`);
    expect(merged.datasets[0].heldSource).toBeUndefined();
  });
});
