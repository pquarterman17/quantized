// The cell-looks contract, TypeScript half: the stored sidecar -> the Excel wire (worksheetLooksWire.ts) and the look each
// cell shows on screen, against tests/fixtures/wire/cell_looks.json. The Python half (tests/test_table_looks.py) reads the
// same file and checks the cells of the written .xlsx.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { worksheetLooksWire } from "../components/Stage/worksheet/worksheetLooksWire";
import { LOOK_COLORS, lookColors, looksOf, resolveLook } from "./cellLooks";
import { CELL_LOOKS_KEY } from "./rowSidecars";
import type { Dataset } from "./types";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/cell_looks.json"), "utf-8"));

const ds = (): Dataset => ({
  id: "s",
  name: "s",
  data: { time: [1, 2, 3, 4], values: [[1, 1], [2, 2], [3, 3], [4, 4]], labels: FIXTURE.labels, units: ["", ""], metadata: { [CELL_LOOKS_KEY]: FIXTURE.sidecar } },
});

describe("cell looks wire fixture", () => {
  it("the Excel wire is what the fixture says", () => {
    expect(worksheetLooksWire(ds(), FIXTURE.exportRows)).toEqual(FIXTURE.wire);
  });

  it("every exported cell shows on screen what the fixture says the Excel cell shows", () => {
    const map = looksOf(ds().data.metadata);
    for (const want of FIXTURE.shown) {
      const look = resolveLook(map, FIXTURE.exportRows[want.row], want.col - 1); // exported column 0 is X (-1)
      const { background, color } = look ? lookColors(look) : { background: undefined, color: undefined };
      expect({ fill: background ?? null, font: color ?? null, bold: !!look?.bold, italic: !!look?.italic, align: look?.align ?? null }, JSON.stringify(want)).toEqual({
        fill: want.fill, font: want.font, bold: want.bold, italic: want.italic, align: want.align,
      });
    }
  });

  it("a sheet without looks sends none, and the palette is all #rrggbb", () => {
    const plain = ds();
    plain.data = { ...plain.data, metadata: {} };
    expect(worksheetLooksWire(plain, [0, 1])).toBeUndefined();
    for (const hex of Object.values(LOOK_COLORS)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  });
});
