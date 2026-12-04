// An untouched polar plot draws exactly what it drew before the polar options existed: every canvas call, in order, with its
// arguments, is pinned against a recording made from the code of that day (`__fixtures__/polarDrawCalls.json`). The fixture is
// written only on purpose: POLAR_CALLS_WRITE=1 npx vitest run src/components/Stage/PolarStage.pixels.test.tsx

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import PolarStageCore from "./PolarStageCore";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__", "polarDrawCalls.json");
const ds: Dataset = {
  id: "p", name: "polar.dat", excludedRows: [],
  data: {
    time: Array.from({ length: 60 }, (_v, r) => r * 6),
    values: Array.from({ length: 60 }, (_v, r) => [1 + Math.sin((r / 60) * 6.283) ** 2, 3 - r / 30]),
    labels: ["R", "S"], units: ["", ""], metadata: {},
  },
};

let log: string[] = [];
const round = (v: unknown): unknown => (typeof v === "number" ? Number(v.toPrecision(10)) : v);
const state: Record<string, unknown> = {};
const ctx = new Proxy(state, {
  get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => void log.push(`${k}(${args.map((a) => JSON.stringify(round(a))).join(",")})`)),
  set: (t, k: string, v) => (log.push(`${k}=${JSON.stringify(round(v))}`), (t[k] = v), true),
}) as unknown as CanvasRenderingContext2D;

let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  log = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const SIZES: [number, number][] = [[600, 400], [950, 700], [420, 520]];
function record(w: number, h: number, extra: Record<string, unknown> = {}): string[] {
  log = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(w);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(h);
  render(<PolarStageCore dataset={ds} yKeys={null} seriesStyles={{ 1: { color: "#d62728", width: 2 } }} showGrid theme="dark" accent="violet" {...extra} />);
  return [...log];
}

describe("an untouched polar plot", () => {
  it("makes the canvas calls it made before the polar options", () => {
    const now = Object.fromEntries(SIZES.map(([w, h]) => [`${w}x${h}`, record(w, h)]));
    if (process.env.POLAR_CALLS_WRITE) writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + "\n");
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf-8")));
  });
});
