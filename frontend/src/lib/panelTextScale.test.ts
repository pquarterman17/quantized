// The free-text rule of a banded page (tests/fixtures/wire/page_text_scale.json; tests/test_figure_page_text_scale.py reads the same cases).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { bandScaleOf, noteLookPx } from "./annotationGeometry";
import type { Annotation } from "./plotDecorTypes";
import { BAND_FLOOR } from "./panelBandScale";
import { pageTextScale, scaledNotes } from "./panelTextScale";

type Case = { name: string; s: number; base: number; plotW?: number; export_only?: boolean; notes: Partial<Annotation>[]; sizes: (number | null)[] };
const FX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/page_text_scale.json"), "utf-8")) as { cases: Case[] };

/** The px a note is drawn at in a plot `plotW` wide whose base font is `base` px: what `annotationLayout` resolves (size, else the look's, else the base times the band scale). */
const drawnPx = (a: Annotation, base: number, plotW: number): number =>
  a.size ?? noteLookPx(plotW, a, `${base}px sans-serif`) ?? base * (bandScaleOf(a) ?? 1);

describe("page text scale", () => {
  it.each(FX.cases.filter((c) => !c.export_only))("matches the wire case: $name", (c) => {
    const notes = c.notes.map((n, i) => ({ id: `n${i}`, x: 0, y: 0, ...n })) as Annotation[];
    const got = scaledNotes(notes, c.s) ?? [];
    got.forEach((a, i) => {
      if (c.sizes[i] === null) expect(a.size).toBeUndefined();
      else expect(drawnPx(a, c.base, c.plotW ?? 0)).toBeCloseTo(c.sizes[i]!, 3);
    });
  });

  it("returns the very notes it was given when the page needs no scale", () => {
    const notes = [{ id: "a", x: 0, y: 0, text: "t" }];
    expect(scaledNotes(notes, 1)).toBe(notes);
    expect(scaledNotes(undefined, 0.7)).toBeUndefined();
  });

  it("never sets a size on an unsized note: an imported note with one would not be kept in its frame", () => {
    const [n] = scaledNotes([{ id: "figann-1", x: 0, y: 0, text: "t", corner: true, look: { pt: 6, fw: 100 } }], 0.7)!;
    expect(n.size).toBeUndefined();
    expect(bandScaleOf(n)).toBe(0.7);
  });

  it("never scales under the band floor, and a plan of 1 or none is no scale", () => {
    expect(pageTextScale(null)).toBe(1);
    expect(pageTextScale({ scale: 1 })).toBe(1);
    expect(pageTextScale({ scale: BAND_FLOOR })).toBe(BAND_FLOOR);
  });
});
