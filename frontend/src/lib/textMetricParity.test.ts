// The screen and the export decide whether a title fits from the SAME width: Arimo's linear advances. The width in em of each
// title is pinned in `tests/fixtures/wire/text_metric_parity.json` (Python half: `tests/test_text_metric_parity.py`, which
// holds matplotlib's text to it at every dpi). Here the screen's fit ruling (`planTitle`, `<=` the room) is run on the same
// borderline rooms (1 % under / over the title) and must decide as the fixture says. (The canvas' own `measureText` was
// measured against the same em numbers in Chromium with the app's WOFF2 faces: worst case 0.18 % over 30 title/size pairs;
// jsdom has no canvas, so that is not a unit test.)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { planTitle } from "./axisTitleFit";

interface Room { size_px: number; room_px: number; fits: boolean }
interface Case { text: string; em: number; rooms: Room[] }
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/text_metric_parity.json");
const data = JSON.parse(readFileSync(FIXTURE, "utf-8")) as { cases: Case[] };

describe("the screen's title fit on the shared borderline rooms", () => {
  for (const c of data.cases) {
    it(c.text, () => {
      for (const r of c.rooms) {
        const plan = planTitle(c.text, r.room_px, (s) => (s === c.text ? c.em * r.size_px : s.length * 0.45 * r.size_px), false);
        expect(plan === null, `${r.size_px}px in ${r.room_px}px`).toBe(r.fits);
      }
    });
  }
});
