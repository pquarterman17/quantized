// A results table beside its plot on a Figure Page (calc/figure_table_beside + figure_table_cells), through the real product
// path: a Curve fit on dense data -> "Add results table to graph" -> two plot windows (one with the table, one without)
// click-assigned to the two slots of a page -> the page's own render request carries the auto table on slot 1 only -> the same
// request re-posted at a real page size comes back as a PNG that is saved for a look (never the Export button: it opens a native
// Save dialog). The extents (table right of its axes, inside its cell, page size kept) are asserted in tests/test_figure_table_panels.py.

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

interface PanelBody { figure: { overrides?: { layers?: { kind: string; auto?: boolean; rows: string[][] }[] } } }
interface PageBody { fmt?: string; width_in?: number; height_in?: number; panels: PanelBody[] }

const isPageRender = (r: { method(): string; url(): string }): boolean =>
  r.method() === "POST" && new URL(r.url()).pathname === "/api/export/figure-page";

async function addFitTable(page: Page): Promise<void> {
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Results table on graph", { exact: true }).click();
  await panel.getByRole("button", { name: "Add results table to graph" }).click();
  await expect(page.locator("[data-layer-kind=table]")).toBeVisible();
}

test("an auto results table rides a Figure Page slot and is drawn beside its plot", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "New Graph Window"); // the plot without a table: the same data
  await addFitTable(page); // on this new, focused window
  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  const sources = win.locator('[title="Drag onto a slot, or click to assign"]');
  await expect(sources.first()).toBeVisible();
  const n = await sources.count();
  expect(n).toBeGreaterThanOrEqual(2);

  // The render request (the debounced preview) once both slots are filled: slot 1 is the window with the table.
  const rendered = page.waitForRequest((r) => {
    if (!isPageRender(r)) return false;
    const b = r.postDataJSON() as PageBody;
    return b.panels.length === 2 && b.panels.some((p) => (p.figure.overrides?.layers ?? []).length > 0);
  }, { timeout: 30_000 });
  await win.locator('[data-slot-index="0"]').click();
  await sources.nth(0).click();
  await win.locator('[data-slot-index="1"]').click();
  await sources.nth(1).click();
  const req = await rendered;
  const body = req.postDataJSON() as PageBody;
  const withTable = body.panels.filter((p) => (p.figure.overrides?.layers ?? []).some((l) => l.kind === "table"));
  expect(withTable, "exactly one slot carries the table").toHaveLength(1);
  const layer = withTable[0]!.figure.overrides!.layers!.find((l) => l.kind === "table")!;
  expect(layer.auto, "the app-placed table keeps `auto`, so the page may put it beside").toBe(true);
  expect(layer.rows.length).toBeGreaterThan(2);

  // Re-post the app's own request at a real page size and keep the PNG (a look, not a click on Export).
  const headers = await req.allHeaders();
  delete headers["content-length"];
  const res = await page.request.post(req.url(), {
    headers,
    data: { ...body, fmt: "png", dpi: 110, width_in: 9, height_in: 4 },
  });
  expect(res.ok()).toBe(true);
  const png = await res.body();
  expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  writeFileSync(test.info().outputPath("u10-page-table-beside.png"), png);
  expect(res.headers()["x-figure-warnings"], "a page with room has nothing to report").toBeUndefined();

  // A narrow page cannot hold the table beside its panel: it keeps the least-covered place, clear of the legend, and the response says so.
  const narrow = await page.request.post(req.url(), { headers, data: { ...body, fmt: "png", dpi: 120, width_in: 3.5, height_in: 2.5 } });
  expect(narrow.ok()).toBe(true);
  const said = JSON.parse(narrow.headers()["x-figure-warnings"] ?? "[]") as string[];
  expect(said.some((w) => w.includes("results table"))).toBe(true);
  writeFileSync(test.info().outputPath("u10-page-table-3.5in.png"), await narrow.body());
  await page.screenshot({ path: test.info().outputPath("u10-page-composer.png") });
});
