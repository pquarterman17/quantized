// A Y title longer than its short panel is drawn once over a stack (cases shared with the export:
// tests/fixtures/wire/shared_title.json, read by tests/test_figure_shared_title.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { sharedYTitles } from "./panelSharedTitle";

interface Case { name: string; cells: { rect: number[]; label: string; px: number; inset: boolean }[]; expect: [number, number[], number[], string, number][] }
const FX: { cases: Case[] } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/shared_title.json"), "utf-8"));

describe("sharedYTitles: the shared wire cases", () => {
  for (const c of FX.cases) {
    it(c.name, () => {
      const got = sharedYTitles(c.cells.map((x) => ({ rect: { left: x.rect[0], top: x.rect[1], width: x.rect[2], height: x.rect[3] }, label: x.label, px: x.px, inset: x.inset })));
      expect(got.map((g) => [g.owner, g.members, g.drop, g.text, g.scale])).toEqual(c.expect);
    });
  }
});
