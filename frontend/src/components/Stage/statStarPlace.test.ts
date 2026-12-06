// A page's significance star clears its bracket's bar and stays inside the frame; pinned by `tests/fixtures/wire/star_place.json`, which
// `tests/test_star_place.py` reads too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { starPlace } from "./statStarPlace";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/star_place.json"), "utf-8")) as {
  cases: { name: string; anchor: "tc" | "bc"; y: number; bars: number[]; size: number; gap: number; floor: number; ceil: number; expect: { anchor: string; y: number } }[];
};

describe("page star placement", () => {
  it.each(FIX.cases)("$name", (c) => expect(starPlace(c.anchor, c.y, c.bars, c.size, c.gap, c.floor, c.ceil)).toEqual(c.expect));
});
