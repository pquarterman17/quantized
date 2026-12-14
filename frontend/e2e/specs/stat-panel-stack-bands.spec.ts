// Three statistics panels (box, Q-Q, histogram) stacked on one multi-panel page, at two window heights, through a real browser
// and the real backend: a shrinking page shrinks each stat panel's margins and text with the band plan, the cells draw their
// canvas inside the panel box, and the page export (re-POSTed from the app's own request) draws every panel. With QZ_SHOTS_DIR
// set the screen and export pictures are written there. Not `@core`.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const SHOTS = process.env.QZ_SHOTS_DIR;

async function seedStack(page: Page, modes: string[]): Promise<void> {
  await page.evaluate((modes) => {
    const app = (window as unknown as { __qz: { useApp: { getState: () => { activeId: string }; setState: (p: object) => void } } }).__qz.useApp;
    const id = app.getState().activeId;
    const panels = modes.map((mode, i) => ({ sourceFigureIds: [`f${i}`],
      datasetId: id, xKey: null, yKeys: [], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: i, col: 0,
      frameRect: { left: 0.14, top: i / 3 + 0.03, width: 0.82, height: 0.22 }, layoutAspect: 1.1,
      stat: { picks: { mode } },
    }));
    app.setState({ stackMode: true, composition: { kind: "spatial", panels } });
  }, modes);
}

/** Every text-bearing canvas/DOM box inside one stat cell stays inside the cell: no clipped edge. */
async function cellsHoldTheirCanvas(page: Page): Promise<{ cell: DOMRect; canvas: DOMRect }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="stat-panel-cell"]')].map((c) => ({
      cell: c.getBoundingClientRect().toJSON(),
      canvas: (c.querySelector("canvas") as HTMLCanvasElement).getBoundingClientRect().toJSON(),
    })) as never,
  );
}

for (const height of [900, 560]) {
  test(`three stat panels stacked, window ${height} px high: screen and export`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height });
    await classicLayout(page);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("lot-wafer-thickness.csv"));
    await waitForDatasetCount(page, 1);
    await seedStack(page, ["box", "qq", "histogram"]);
    const cells = page.getByTestId("stat-panel-cell");
    await expect(cells).toHaveCount(3, { timeout: 20_000 });
    await expect(cells.first().locator("canvas")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    // the shrunk window engages the band plan (scale < 1) and drops what has no room; the tall one leaves the default bands
    const scales = await cells.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-band-scale"))));
    if (height === 900) expect(scales).toEqual([1, 1, 1]);
    else expect(Math.min(...scales)).toBeLessThan(1);
    const boxes = await cellsHoldTheirCanvas(page);
    for (const { cell, canvas } of boxes) {
      expect(canvas.left).toBeGreaterThanOrEqual(cell.left - 1);
      expect(canvas.right).toBeLessThanOrEqual(cell.right + 1);
      expect(canvas.top).toBeGreaterThanOrEqual(cell.top - 1);
      expect(canvas.bottom).toBeLessThanOrEqual(cell.bottom + 1);
    }
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `stat-stack-screen-${height}.png`) });
    }
    // the page export draws box, violin and strip statistics panels (a Q-Q or histogram panel is refused by name), so the export leg stacks those
    await seedStack(page, ["box", "violin", "strip"]);
    await expect(cells.first().locator("canvas")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `stat-stack-screen-export-set-${height}.png`) });
    const exported = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/export/figure-page");
    await runPaletteCommand(page, "Export figure");
    const dlg = page.getByRole("dialog", { name: /Export/ });
    await dlg.getByRole("combobox").first().selectOption("png");
    await dlg.getByRole("button", { name: /^Export$/ }).click();
    const res = await exported;
    expect(res.ok(), (await res.text()).slice(0, 600)).toBe(true);
    const body = res.request().postDataJSON() as { panels: { stat?: { kind: string }; hide_x?: boolean }[]; width_in?: number; height_in?: number };
    expect(body.panels).toHaveLength(3);
    expect(body.panels.every((p) => !!p.stat)).toBe(true);
    // a stat cell draws its own X axis on screen (the plan drops it where there is no room), so the export never blanks it by the shared-axis rule
    expect(body.panels.some((p) => p.hide_x)).toBe(false);
    if (SHOTS) writeFileSync(path.join(SHOTS, `stat-stack-export-${height}.png`), await res.body());
  });
}
