// The panel-title rule (F-1614) against the cases the export's twin reads (`tests/test_figure_panel_title.py`): one fixture, one answer.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { legendsInTheWay, panelTitles, type TitledPanel } from "./panelTitles";

type Box = [number, number, number, number];
interface Case {
  name: string; top: number; width: number;
  panels: { rect: Box; out?: Box; title?: string; px?: number; parent?: number; held?: boolean; avoid?: Box[]; riding?: Box[] }[];
  in_the_way?: number[];
  rects: Box[];
  titles: ({ lines: string[]; px: number; left: number; top: number; width: number; cut: boolean } | null)[];
}
const FX = JSON.parse(readFileSync(resolve(__dirname, "../../../tests/fixtures/wire/panel_titles.json"), "utf8")) as { glyph_em: number; cases: Case[] };
const rect = ([left, top, width, height]: Box) => ({ left, top, width, height });

describe("the titles of a page's panels", () => {
  it.each(FX.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const measure = (text: string, px: number) => text.length * px * FX.glyph_em;
    const ps = c.panels.map((p): TitledPanel => {
      const [l, t, r, b] = p.out ?? [0, 0, 0, 0];
      return { rect: rect(p.rect), out: { l, t, r, b }, title: p.title ?? "", px: p.px ?? 16, parent: p.parent ?? -1, held: p.held ?? false, avoid: (p.avoid ?? []).map(rect), riding: (p.riding ?? []).map(rect) };
    });
    const got = panelTitles(ps, c.top, c.width, measure);
    expect(legendsInTheWay(ps.map((p, i) => ({ ...p, rect: got.rects[i] })), got.titles, c.top, c.width, measure)).toEqual(c.in_the_way ?? []);
    got.rects.forEach((r, i) => [r.left, r.top, r.width, r.height].forEach((v, k) => expect(v).toBeCloseTo(c.rects[i][k], 6)));
    got.titles.forEach((t, i) => {
      const want = c.titles[i];
      if (!want || !t) return expect(t).toBe(want);
      expect([t.lines, t.cut]).toEqual([want.lines, want.cut]);
      ([t.px, t.left, t.top, t.width] as const).forEach((v, k) => expect(v).toBeCloseTo([want.px, want.left, want.top, want.width][k], 6));
    });
  });
});
