// The merged-cells contract, TypeScript half: the stored sidecar -> the Excel wire, against tests/fixtures/wire/cell_merges.json.
// The Python half (tests/test_table_merges.py) reads the same file and checks the merged ranges of the written .xlsx.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { worksheetLooksWire } from "../components/Stage/worksheet/worksheetLooksWire";
import { CELL_MERGES_KEY } from "./cellMerges";
import type { Dataset } from "./types";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/cell_merges.json"), "utf-8"));
const ds = (merges: unknown): Dataset => ({
  id: "s",
  name: "s",
  data: { time: [1, 2, 3, 4], values: [[1, 1], [2, 2], [3, 3], [4, 4]], labels: FIXTURE.labels, units: ["", ""], metadata: { [CELL_MERGES_KEY]: merges } },
});

describe("merged cells wire fixture", () => {
  it("the Excel wire is what the fixture says (a lone cell is no block)", () => {
    expect(worksheetLooksWire(ds(FIXTURE.sidecar), FIXTURE.exportRows, false, { merges: true })).toEqual(FIXTURE.wire);
  });
  it("a block whose rows the export does not keep side by side is not sent", () => {
    expect(worksheetLooksWire(ds(FIXTURE.sidecar), [0, 1, 3, 2], false, { merges: true })).toBeUndefined();
    expect(worksheetLooksWire(ds(FIXTURE.sidecar), [0, 3], false, { merges: true })).toBeUndefined();
  });
  it("by default no merged range is written, so every cell's value reaches the file", () => {
    expect(worksheetLooksWire(ds(FIXTURE.sidecar), FIXTURE.exportRows)).toBeUndefined();
  });
  it("a sheet without merges sends no merges key", () => {
    expect(worksheetLooksWire(ds({}), FIXTURE.exportRows)).toBeUndefined();
  });
});
