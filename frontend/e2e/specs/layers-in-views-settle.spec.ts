// Layers on stacked, x-break, facet and page-grid views settle and stay settled (see table-legend-settle.spec.ts): at small stage sizes, and
// under CPU x4, once the layout is quiet no box moves, no table room changes and no plot is rebuilt. The beside decision reads the panels'
// width with the room already given back (Stage/tableBesideLive), so narrowing the row cannot change the answer.

import { expect, test, type Page } from "@playwright/test";

import { classicLayout } from "../utils/harness";
import { setStage } from "../utils/stageLayout";
import { fitWithLayers, showView, type View } from "../utils/viewLayers";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const SIZES: [number, number][] = [[360, 300], [420, 308], [520, 360], [700, 420]];
const WATCH_MS = 1500;

/** Every box that could move, as one comparable string (whole pixels). */
const snapshot = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const r = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
    return JSON.stringify([
      stage.style.getPropertyValue("--qz-table-room"),
      [...document.querySelectorAll(".qzk-stage .u-over")].map(r),
      [...document.querySelectorAll("[data-testid=graph-layer]")].map(r),
      [...document.querySelectorAll("[data-testid=layers-not-drawn]")].map(r),
    ]);
  });

async function quiet(page: Page, what: string, timeoutMs = 12_000): Promise<void> {
  const seen: string[] = [];
  let run = 0;
  let last = "";
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await page.waitForTimeout(100);
    const now = await snapshot(page);
    run = now === last ? run + 1 : 0;
    if (now !== last) seen.push(now);
    last = now;
    if (run >= 6) return;
  }
  throw new Error(`${what}: never went quiet; last states:\n${seen.slice(-5).join("\n")}`);
}

async function stayQuiet(page: Page, what: string): Promise<void> {
  await page.evaluate(() => document.querySelectorAll<HTMLElement>(".qzk-stage .u-over").forEach((e) => { e.dataset.stamp = "kept"; }));
  const first = await snapshot(page);
  const t0 = Date.now();
  while (Date.now() - t0 < WATCH_MS) {
    await page.waitForTimeout(100);
    expect(await snapshot(page), `${what}: a box moved after the layout went quiet`).toBe(first);
  }
  const rebuilt = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".qzk-stage .u-over")].some((e) => e.dataset.stamp !== "kept"));
  expect(rebuilt, `${what}: a graph was rebuilt after the layout went quiet`).toBe(false);
}

const AT = { inset: [0.5, 0.4, 0.22, 0.18], image: [0.7, 0.06, 0.1, 0.1] };
const VIEWS: [View, string][] = [["stack", "three-channel.csv"], ["breakx", "three-channel.csv"], ["facet", "grouped-runs.csv"], ["grid", "three-channel.csv"], ["breakx", "nine-curves.csv"]];

for (const [view, fixture] of VIEWS) {
  test(`${view} on ${fixture}: every small stage size settles and stays settled, also with CPU x4`, async ({ page }) => {
    test.setTimeout(240_000);
    await fitWithLayers(page, fixture, AT);
    await page.getByRole("button", { name: "Close Curve fit" }).click();
    await showView(page, view);
    for (const [w, h] of SIZES) {
      await setStage(page, w, h);
      await quiet(page, `${view} ${w}x${h}`);
      await stayQuiet(page, `${view} ${w}x${h}`);
    }
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    for (const [w, h] of SIZES.slice(0, 2)) {
      await setStage(page, w, h);
      await quiet(page, `${view} x4 ${w}x${h}`, 25_000);
      await stayQuiet(page, `${view} x4 ${w}x${h}`);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  });
}
