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

// A star that hangs inside its bracket keeps clear of the whisker caps under the arms; pinned by `tests/fixtures/wire/star_nudge.json`.
import { starNudge, type StarArm } from "./statStarPlace";

const NUDGE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/star_nudge.json"), "utf-8")) as {
  cases: { name: string; cx: number; anchor: "tc" | "bc"; y: number; size: number; width: number; arms: StarArm[]; cap_half: number; gap: number; expect: number }[];
};

describe("page star nudge", () => {
  it.each(NUDGE.cases)("$name", (c) => expect(starNudge(c.cx, c.anchor, c.y, c.size, c.width, c.arms, c.cap_half, c.gap)).toBe(c.expect));
});
