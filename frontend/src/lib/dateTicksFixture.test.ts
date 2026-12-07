// A calendar X axis puts its ticks at the same round positions on screen and in
// the export (acceptance 10 C4): the screen showed 09:00 and 12:00, the SVG
// 09:03 and 10:26. Pinned as a SHARED wire fixture
// (`tests/fixtures/wire/date_ticks.json`): each case is a real uPlot instance
// drawing a date axis over [lo, hi]; the backend half
// (`tests/test_date_ticks.py`, `calc/date_ticks.py`) must land on the same
// ticks at the same plot width. `clock` records whether the labels carry a
// time of day: a `date` axis over less than a day does (two ticks may never
// share a label), on screen and in the export alike. `label_chars` is the longest label the
// screen drew: the export request carries it (`x_fmt.labelChars`, `lib/liveTickStepsSpec`) so its
// step follows the screen's label width instead of its own estimate of it.
//
// Regenerate only after a DELIBERATE rule change:
//   DATE_TICKS_FIXTURE_WRITE=1 npx vitest run src/lib/dateTicksFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const g = globalThis as unknown as Record<string, unknown>;
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} };
});

import uPlot from "uplot";

import "./uplotPaths";

import { loadAxisExtras } from "./axisExtrasHook";
import { multiYView, newExtraYAxis } from "./multiY";
import { type DateMode, dateTickTexts } from "./dateTickText";
import { buildColumns } from "./plotdata";
import type { DataStruct, TickMode } from "./types";
import { buildOpts } from "./uplotOpts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "date_ticks.json");
const at = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;

interface Case { name: string; mode: TickMode; lo: number; hi: number }
interface YCase extends Case { plot_px: number; ticks: number[]; labels: (string | null)[] }
const CASES: Case[] = [
  { name: "an afternoon, hourly", mode: "datetime", lo: at(2026, 3, 1, 9, 3), hi: at(2026, 3, 1, 17, 26) },
  { name: "a morning in minutes", mode: "datetime", lo: at(2026, 3, 1, 9, 3, 20), hi: at(2026, 3, 1, 10, 26, 40) },
  { name: "ninety seconds", mode: "datetime", lo: at(2026, 3, 1, 9, 0, 7), hi: at(2026, 3, 1, 9, 1, 37) },
  { name: "three days", mode: "datetime", lo: at(2026, 3, 1, 5, 40), hi: at(2026, 3, 4, 11, 10) },
  { name: "a fortnight, date only", mode: "date", lo: at(2026, 3, 2), hi: at(2026, 3, 16) },
  { name: "a year and a half, months", mode: "datetime", lo: at(2025, 2, 11, 6), hi: at(2026, 8, 20, 18) },
  { name: "eight years", mode: "date", lo: at(2018, 5, 3), hi: at(2026, 9, 9) },
  { name: "the date format over less than a day still shows the clock", mode: "date", lo: at(2026, 3, 1, 9, 3), hi: at(2026, 3, 1, 17, 26) },
  { name: "the time format over a fortnight shows the date", mode: "time", lo: at(2026, 3, 2), hi: at(2026, 3, 16) },
  { name: "from mid-day over three days", mode: "datetime", lo: at(2026, 3, 1, 12), hi: at(2026, 3, 4, 12) },
  { name: "a few minutes, from half past", mode: "datetime", lo: at(2026, 3, 1, 9, 0, 30), hi: at(2026, 3, 1, 9, 4, 10) },
  { name: "months, from the 31st", mode: "date", lo: at(2025, 1, 31), hi: at(2026, 6, 30) },
];

const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });

async function screen(c: Case) {
  const data: DataStruct = { time: [c.lo, c.hi], values: [[1], [2]], labels: ["y"], units: [""], metadata: { time_is_datetime: true } } as unknown as DataStruct;
  const payload = buildColumns(data);
  const opts = buildOpts(payload, {
    width: 700, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    xFmt: { mode: c.mode, digits: 2 },
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  u.redraw(); // the tick spacing reads the labels of the previous draw
  u.redraw();
  const axis = u.axes[0] as unknown as { _splits: number[]; _found: [number, number]; _values: (string | null)[] };
  return { ticks: [...axis._splits], labels: axis._values, plot_px: u.bbox.width / uPlot.pxRatio };
}

/** A date Y axis (item 54): the same patterns, ticked at uPlot's own 30 px spacing; the view is the scale uPlot ranged. */
async function screenY(c: Case) {
  const data: DataStruct = { time: [0, 1], values: [[c.lo], [c.hi]], labels: ["when"], units: [""], metadata: { time_columns: { when: "datetime" } } } as unknown as DataStruct;
  const payload = buildColumns(data, null, null, [0]);
  const opts = buildOpts(payload, {
    width: 700, height: 500, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    yFmt: { mode: c.mode, digits: 2 },
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  u.redraw();
  u.redraw();
  const axis = u.axes[1] as unknown as { _splits: number[]; _values: (string | null)[] };
  return { lo: u.scales.y.min as number, hi: u.scales.y.max as number, ticks: [...axis._splits], labels: axis._values, plot_px: u.bbox.height / uPlot.pxRatio };
}

/** A date Y2 (`n` 2) or Y3 (`n` 3) axis beside a number Y1: the same scale and ticks, read off the axis of that number. */
async function screenYn(c: Case, n: 2 | 3) {
  await loadAxisExtras();
  const data: DataStruct = { time: [0, 1], values: [[1, c.lo], [2, c.hi]], labels: ["num", "when"], units: ["", ""], metadata: { time_columns: { when: "datetime" } } } as unknown as DataStruct;
  const fmt = { mode: "auto", digits: 2 } as const;
  let payload = buildColumns(data, n === 2 ? [1] : null, null, [0, 1]);
  let axes: ReturnType<typeof multiYView>["axes"] = [];
  if (n === 3) ({ payload: payload, axes } = multiYView(payload, [0, 1], { yAxes: [newExtraYAxis()], yAxisOf: { 1: 3 }, yScale: "linear", yFmt: fmt, groupKey: null, y2Keys: null, active: { id: "d", name: "d", data } as never, multiPanel: false }) as { payload: typeof payload; axes: typeof axes });
  const opts = buildOpts(payload, {
    width: 700, height: 500, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    yFmt: fmt, ...(axes.length ? { yAxes: axes } : {}),
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  u.redraw();
  u.redraw();
  const axis = u.axes.find((a) => a.scale === `y${n}`) as unknown as { _splits: number[]; _values: (string | null)[] };
  return { lo: u.scales[`y${n}`].min as number, hi: u.scales[`y${n}`].max as number, ticks: [...axis._splits], labels: axis._values, plot_px: u.bbox.height / uPlot.pxRatio };
}

async function fresh() {
  const cases = [];
  for (const c of CASES) {
    const s = await screen(c);
    cases.push({
      name: c.name, mode: c.mode, lo: c.lo, hi: c.hi, plot_px: Math.round(s.plot_px * 100) / 100, font_px: 12,
      ticks: s.ticks, texts: dateTickTexts(s.ticks, c.mode as DateMode), label_chars: Math.max(...s.labels.map((l) => l?.replace(/^[\d-]{10} (?=\d\d:)/, "").length ?? 0)), clock: s.labels.some((l) => /\d:\d\d/.test(l ?? "")),
    });
  }
  const ycases = [];
  for (const c of CASES) {
    const s = await screenY(c);
    ycases.push({ name: c.name, mode: c.mode, lo: s.lo, hi: s.hi, plot_px: Math.round(s.plot_px * 100) / 100, ticks: s.ticks, labels: s.labels });
  }
  const y2cases: YCase[] = [];
  const y3cases: YCase[] = [];
  for (const c of CASES) {
    for (const [list, n] of [[y2cases, 2], [y3cases, 3]] as const) {
      const s = await screenYn(c, n);
      list.push({ name: c.name, mode: c.mode, lo: s.lo, hi: s.hi, plot_px: Math.round(s.plot_px * 100) / 100, ticks: s.ticks, labels: s.labels });
    }
  }
  return { cases, ycases, y2cases, y3cases };
}

describe("a date axis ticks at the same round positions on screen and in export", () => {
  it("matches the committed fixture the backend half reads", async () => {
    const now = await fresh();
    if (process.env.DATE_TICKS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });

  it("a date Y2 and Y3 axis tick as the left Y does, over the same view (one rule for every Y axis)", async () => {
    const { ycases, y2cases, y3cases } = await fresh();
    for (const other of [y2cases, y3cases]) {
      expect(other.map((c) => ({ ...c, labels: undefined }))).toEqual(ycases.map((c) => ({ ...c, labels: undefined })));
      expect(other.map((c) => c.labels)).toEqual(ycases.map((c) => c.labels));
    }
  });

  it("starts exactly at the axis start and steps from it, not at round times", async () => {
    const { cases } = await fresh();
    for (const c of cases) expect(c.ticks[0]).toBe(c.lo); // Origin: the date axis begins at its From value
    const afternoon = cases[0]!;
    expect(afternoon.ticks.map((t, i) => i && t - afternoon.ticks[i - 1]!).slice(1).every((d) => d === afternoon.ticks[1]! - afternoon.ticks[0]!)).toBe(true);
    const midDay = cases[9]!; // From at 12:00: the ticks stay on it, and none reads as a bare date (a bare date means midnight)
    expect(midDay.texts.filter((l) => l && !/\d\d:\d\d/.test(l)).length).toBe(0); // none is worded as a bare date: a bare date means midnight
    expect(midDay.ticks.every((t) => t % 3600 === 0 && (t - midDay.lo) % (midDay.ticks[1]! - midDay.ticks[0]!) === 0)).toBe(true);
    const months = cases[11]!; // from 31 January, three months at a time: the day clamps to the month's last
    expect(months.ticks.slice(0, 3).map((t) => new Date(t * 1000).toISOString().slice(0, 10))).toEqual(["2025-01-31", "2025-04-30", "2025-07-31"]);
    expect(cases[4]!.clock).toBe(false); // the date format over a fortnight: dates only
    expect(cases[7]!.clock).toBe(true); // ...and over an afternoon, the clock, on both sides
  });
});
