// CSS-only pins (jsdom does not lay out): a legend row in a narrow plot keeps its swatch beside, never under, its text.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "shell.css"), "utf8");

it("the swatch toggle never shrinks, so a narrow row clips its text, not its swatch", () => {
  expect(css).toMatch(/\.qzk-legend \.qzk-legend-toggle:not\(:has\(\.qzk-legend-label\)\) \{ flex: 0 0 auto; \}/);
});

it("a tiny frame gets a compact legend (small swatch, text floor) that stays wider than its swatch", () => {
  expect(css).toMatch(/\[data-tiny-frame\] > \.qzk-legend \{[^}]*--lg-sw: 12px/);
  expect(css).toMatch(/\[data-tiny-frame\] > \.qzk-legend \.it \{[^}]*min\(.*, 11px\)/);
  expect(css).toMatch(/\[data-tiny-frame\] > \.qzk-legend\.auto \{ max-width: max\(/);
});

it("the background window's legend ellipsizes its label inside its toggle", () => {
  expect(css).toMatch(/\.qzk-legend-toggle:has\(\.qzk-legend-label\) \{ overflow: hidden; \}/);
});
