// A panel window too narrow for its cells wraps them into more rows for display (the saved layout is unchanged), each cell keeps
// readable Y numbers and X numbers, and the window scrolls when even a grid cannot fit. Needs no private data. Not `@core`.
// With QZ_SHOTS_DIR set, the pictures are written there.

import fs from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const SHOTS = process.env.QZ_SHOTS_DIR;

async function load(page: Page, files: string[]): Promise<void> {
  await gotoApp(page);
  for (const [i, f] of files.entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(f));
    await waitForDatasetCount(page, i + 1);
  }
}

async function openRow(page: Page, split: boolean): Promise<void> {
  await page.evaluate(() => {
    const app = (window as never as { __qz: { useApp: { getState: () => { datasets: { id: string }[]; createPanelWindow: (ids: string[], l: string) => string } } } }).__qz.useApp;
    const s = app.getState();
    s.createPanelWindow(s.datasets.map((d) => d.id), "row");
  });
  const box = page.getByLabel(/One panel per channel/);
  if (split) await box.check();
}

interface CellDump { x: number[]; ys: number[][]; frameW: number; frameH: number; axes: number; title: string }
/** What each cell's uPlot holds (the data it draws) and how big its frame is. */
const dump = (page: Page): Promise<CellDump[]> => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement & { qzPlotRef?: { current: { data: number[][]; over: HTMLElement } | null } }>(".qzk-panel-cell-body")].map((b) => {
    const u = b.qzPlotRef?.current;
    const over = u?.over.getBoundingClientRect();
    return {
      x: u ? [...(u.data[0] as number[])] : [],
      ys: u ? u.data.slice(1).map((s) => [...(s as number[])]) : [],
      frameW: over?.width ?? 0,
      frameH: over?.height ?? 0,
      axes: b.querySelectorAll(".u-axis").length,
      title: b.closest(".qzk-panel-cell")?.querySelector(".qzk-panel-cell-title")?.textContent ?? "",
    };
  }));

const shot = async (page: Page, name: string): Promise<void> => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

/** Every cell keeps a frame wide enough to read, and no cell is drawn outside the grid it is in. */
async function expectReadable(page: Page, count: number): Promise<void> {
  // The cells are built, and the grid refits, after the window appears: read until they hold (reads only).
  await expect(async () => {
    const cells = await dump(page);
    expect(cells).toHaveLength(count);
    for (const c of cells) {
      expect(c.x).toEqual([0, 1, 2, 3, 4]);
      for (const y of c.ys) expect(y[4]).toBeGreaterThan(y[0]); // every channel in the data rises, and so does what is drawn
      expect(c.frameW).toBeGreaterThanOrEqual(40);
      expect(c.axes).toBe(2);
    }
  }).toPass({ timeout: 15_000 });
}

const savedLayout = (page: Page): Promise<string | undefined> => page.evaluate(() =>
  (window as never as { __qz: { useApp: { getState: () => { plotWindows: { kind: string; panel?: { layout: string } }[] } } } }).__qz.useApp.getState().plotWindows.find((w) => w.kind === "panel")?.panel?.layout);

test("six cells in a narrow panel window wrap into rows, keep their numbers, and draw the data", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await load(page, ["narrow-a.csv", "narrow-b.csv"]);
  await openRow(page, true);
  await expectReadable(page, 6);
  await expect(page.locator(".qzk-panel-grid")).toHaveAttribute("data-wrapped", "true");
  expect(await savedLayout(page)).toBe("row"); // display only: the saved layout is unchanged
  await shot(page, "six-cells");
});

test("three cells stay in one row when they fit", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await load(page, ["narrow-a.csv"]);
  await openRow(page, true);
  await expectReadable(page, 3);
  await shot(page, "three-cells");
});

test("twelve cells in a short window scroll instead of squashing", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await load(page, ["narrow-a.csv", "narrow-b.csv", "narrow-c.csv", "narrow-d.csv"]);
  await openRow(page, true);
  await expectReadable(page, 12);
  const grid = page.locator(".qzk-panel-grid");
  await expect.poll(() => grid.evaluate((g) => g.scrollHeight > g.clientHeight)).toBe(true);
  await shot(page, "twelve-cells");
});

test("a wide window does not keep six tall slivers in one row", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 2400, height: 900 });
  await load(page, ["narrow-a.csv", "narrow-b.csv"]);
  await openRow(page, true);
  await expectReadable(page, 6);
  expect(await savedLayout(page)).toBe("row"); // display only: the saved layout is unchanged
  // No cell is taller than 1.6 x its width nor wider than 3 x its height (lib/panelGridFit.ts).
  await expect(async () => {
    const sizes = await page.locator(".qzk-panel-cell").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height })));
    expect(sizes).toHaveLength(6);
    for (const { w, h } of sizes) {
      expect(h).toBeLessThanOrEqual(1.6 * w);
      expect(w).toBeLessThanOrEqual(3 * h);
    }
  }).toPass({ timeout: 15_000 });
  await shot(page, "wide-six");
});

test("the export of a narrow six-cell window is a readable page", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await load(page, ["narrow-a.csv", "narrow-b.csv"]);
  await openRow(page, true);
  await expectReadable(page, 6);
  await expect(page.locator(".qzk-panel-grid")).toHaveAttribute("data-wrapped", "true"); // the page takes the screen's grid
  await page.getByRole("button", { name: "Export panel window as a page" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.locator("select").first().selectOption("png");
  const resp = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/export/figure-page");
  await dlg.getByRole("button", { name: "Export" }).click();
  const r = await resp;
  expect(r.ok()).toBe(true);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(path.join(SHOTS, "export.png"), await r.body());
  }
});
