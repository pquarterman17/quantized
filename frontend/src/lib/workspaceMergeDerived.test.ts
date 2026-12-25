// Append Project keeps a derived worksheet bound to ITS source, not to a
// worksheet already open that happens to share the id.

import { describe, expect, it } from "vitest";

import { mergeWorkspace } from "./workspaceMerge";
import { parseWorkspace, serializeWorkspace, type LoadedWorkspace } from "./workspace";
import type { Dataset } from "./types";

const ds = (id: string, extra: Partial<Dataset> = {}): Dataset => ({
  id,
  name: id,
  data: { time: [1], values: [[1]], labels: ["y"], units: [""], metadata: {} },
  ...extra,
});

function append(incoming: Dataset[]) {
  let n = 0;
  const ws = { datasets: incoming, workbooks: [] } as unknown as LoadedWorkspace;
  return mergeWorkspace([ds("ds-1"), ds("gone")], ws, () => `new-${n++}`, new Set(), () => `wb-${n++}`).datasets.slice(2);
}

describe("Append Project dataset links", () => {
  it("follows the renumbered source", () => {
    const [source, child] = append([
      ds("ds-1"),
      ds("ds-2", { derivedFrom: { datasetId: "ds-1", pipeline: "p" }, versionOf: "ds-1" }),
    ]);
    expect(source.id).not.toBe("ds-1");
    expect(child.derivedFrom?.datasetId).toBe(source.id);
    expect(child.versionOf).toBe(source.id);
  });

  it("binds a source that did not come along to nothing", () => {
    const [child] = append([ds("ds-3", { derivedFrom: { datasetId: "gone", pipeline: "p" } })]);
    expect(["ds-1", "gone", child.id]).not.toContain(child.derivedFrom?.datasetId);
  });

  it("keeps a peak table and a two-input recipe whose source did not come along, through a reopen", () => {
    const peakTable = {
      version: 1,
      peaks: [{ id: 1, center: 1, height: 2, fwhm: 1, area: 3, bg: 0 }],
      provenance: { datasetId: "gone", datasetName: "g", method: "simultaneous", bgCoeffs: [] },
    } as unknown as Dataset["peakTable"];
    const analysisRecipe = { version: 1, kind: "spectral", secondarySource: { datasetId: "gone" } } as unknown as Dataset["analysisRecipe"];
    const [child] = append([ds("ds-3", { peakTable, analysisRecipe })]);
    expect(child.peakTable?.provenance.datasetId).not.toBe("gone");
    expect(child.analysisRecipe).toBeDefined();
    const [back] = parseWorkspace(serializeWorkspace({ datasets: [child] })).datasets;
    expect(back.peakTable?.peaks).toHaveLength(1);
  });
});
