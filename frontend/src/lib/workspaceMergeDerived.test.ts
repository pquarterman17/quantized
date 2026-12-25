// Append Project keeps a derived worksheet bound to ITS source, not to a
// worksheet already open that happens to share the id.

import { describe, expect, it } from "vitest";

import { UNRESOLVED_SOURCE } from "./linkedCurvesLite";
import { mergeWorkspace } from "./workspaceMerge";
import type { LoadedWorkspace } from "./workspace";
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
    expect(child.derivedFrom?.datasetId).toBe(UNRESOLVED_SOURCE);
  });
});
