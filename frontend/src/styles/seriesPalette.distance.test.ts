// Minimum pairwise distance of the colours a default plot actually assigns.
//
// `seriesPalette.cvd.test.ts` audits the cycle under colour-vision deficiency;
// this one audits plain normal vision, for the FIRST N colours (N = 2..8) that a
// plot of N curves draws, in every theme x accent combination the app ships.
// The accent schemes re-point `--series-1` at the accent hue, so before 2026-12
// four of the five accents gave two cycle slots the same hue (amber = series-1
// and series-3: the orange pair on a four-channel reflectometry plot).
//
// Metric: Euclidean distance in OKLab x 100 on the declared OKLCH tokens.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "colors.css"), "utf8");
const TOKEN = /--series-(\d+):\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/g;
type Lab = [number, number, number];

function body(head: string): string {
  const i = css.indexOf(head);
  if (i < 0) throw new Error(`no block ${head}`);
  const open = css.indexOf("{", i);
  return css.slice(open + 1, css.indexOf("}", open));
}

function tokens(block: string): Map<number, Lab> {
  const out = new Map<number, Lab>();
  for (const m of block.matchAll(TOKEN)) {
    const [l, c, h] = [Number(m[2]), Number(m[3]), (Number(m[4]) * Math.PI) / 180];
    out.set(Number(m[1]), [l, c * Math.cos(h), c * Math.sin(h)]);
  }
  return out;
}

function cycle(...blocks: string[]): Lab[] {
  const merged = new Map<number, Lab>();
  for (const b of blocks) for (const [k, v] of tokens(b)) merged.set(k, v);
  return Array.from({ length: 8 }, (_, i) => {
    const lab = merged.get(i + 1);
    if (!lab) throw new Error(`missing --series-${i + 1}`);
    return lab;
  });
}

const dist = (a: Lab, b: Lab) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Smallest pairwise distance and the pair among the first `n` colours. */
function worst(colors: Lab[], n: number): { d: number; i: number; j: number } {
  let w = { d: Infinity, i: 0, j: 0 };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist(colors[i], colors[j]) < w.d) w = { d: dist(colors[i], colors[j]), i, j };
  return w;
}

const DARK = body('[data-theme="dark"]');
const combos: Array<[string, Lab[]]> = [
  ["dark (default)", cycle(DARK)],
  ["light", cycle(body('[data-theme="light"]'))],
  ...["violet", "teal", "ocean", "amber", "rose"].map((a): [string, Lab[]] => [
    `dark + ${a} accent`,
    cycle(DARK, body(`[data-theme="dark"][data-accent="${a}"]`)),
  ]),
];

// Floors measured with margin: the base cycles bottom out at ~12.3 (light) /
// ~12.5 (dark) over all 8; a plain ">0" would accept the old orange pair.
const FLOOR = 11;

describe("series cycle: first N colours are clearly distinguishable", () => {
  for (const [name, colors] of combos) {
    for (let n = 2; n <= 8; n++) {
      it(`${name}: first ${n} colours`, () => {
        const w = worst(colors, n);
        expect(w.d, `series-${w.i + 1} vs series-${w.j + 1}`).toBeGreaterThanOrEqual(FLOOR);
      });
    }
  }
});
