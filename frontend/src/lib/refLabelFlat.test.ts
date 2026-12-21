// The labels of horizontal reference lines try the other end of the plot, then below their line, in the vertical labels' order
// (`firstFree`). The export reads the same cases: `tests/test_figure_refline_flat.py`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { firstFree, flatLabelPlace } from "./refLabelRows";

interface Case { name: string; blocked: [string, string][]; out: [string, string] }
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/refline_flat_labels.json"), "utf8")) as { cases: Case[] };

describe("labels of horizontal reference lines without a place (shared fixture)", () => {
  it.each(FIX.cases)("$name", (c) => {
    expect(flatLabelPlace((p, s) => c.blocked.some(([bp, bs]) => bp === p && bs === s))).toEqual(c.out);
  });
});

describe("firstFree", () => {
  it("tries every side of a row before the next row", () => {
    const tried: string[] = [];
    expect(firstFree(["near", "far"], [0, 1], (a, r) => { tried.push(`${a}${r}`); return a === "near" && r === 1; })).toEqual(["near", 1]);
    expect(tried).toEqual(["near0", "far0", "near1"]);
  });
  it("is null when no place is free", () => {
    expect(firstFree([1], [1, 2], () => false)).toBeNull();
  });
});
