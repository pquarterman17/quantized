// Cell formulas in the Excel export, TypeScript half (SC1): each case's worksheet -> the final columns, the formulas that stay live
// and the reasons the others keep their value, against tests/fixtures/wire/excel_formulas.json. The Python half
// (tests/test_excel_formula_fidelity.py) writes the same payload, recalculates it in LibreOffice and compares every cell
// with the worksheet's own number.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { worksheetFormulasWire } from "./worksheetFormulasWire";
import { worksheetLooksWire } from "./worksheetLooksWire";
import { worksheetTableWire } from "./worksheetTable";

interface Case {
  name: string;
  source: Omit<Dataset, "id" | "name">;
  rows?: number[];
  mergeCells?: boolean;
  wire: unknown;
}
const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../../tests/fixtures/wire/excel_formulas.json"), "utf-8")) as { cases: Case[] };

export function wireOf(c: Case): unknown {
  const ds = { id: "s", name: "s", ...c.source } as Dataset;
  const rows = c.rows ?? ds.data.time.map((_, i) => i);
  const columns = worksheetTableWire(ds, rows);
  const merges = worksheetLooksWire(ds, rows, false, { merges: c.mergeCells === true })?.merges ?? [];
  const { live, fixed } = worksheetFormulasWire(ds, rows, { columns, merges });
  return { columns, merges, formulas: live, fixed };
}

describe("cell formulas wire fixture", () => {
  it.each(FIXTURE.cases)("$name", (c) => {
    expect(wireOf(c)).toEqual(c.wire);
  });
});
