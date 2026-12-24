// Pin one panel free on a grid page and put the panels in link groups, in a real browser: the export request carries the pinned
// panel's rect and the other panel's cell, the link groups ride with the panels, and the window draws both to scale.

import { writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test("pin the second panel free, link X in group A: the export request says so", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 2);

  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  const datasets = win.locator('button[title^="Click to assign"], button[data-native-title^="Click to assign"]'); // the tooltip layer holds the title while hovered
  await datasets.nth(0).click();
  await datasets.nth(1).click();
  await expect(win.getByAltText("figure page preview")).toBeVisible({ timeout: 20_000 });

  await win.locator("[data-slot-index='1']").click();
  await win.getByLabel("Pin panel 2 free").check();
  await win.getByLabel("Link X group").selectOption("A");
  await win.locator("[data-slot-index='0']").click();
  await win.getByLabel("Link X group").selectOption("A");
  await win.locator("[data-slot-index='1']").click();
  await win.getByLabel("Left").fill("60");
  await expect(win.locator("[data-free-panel='1']")).toBeVisible(); // drawn to scale beside the cell panel
  await expect(win.locator("[data-cell-panel='0']")).toBeVisible();
  await expect(win.getByAltText("figure page preview")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath("page-pin-link-dialog.png") });

  const exportResponse = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/export/figure-page" && (r.request().postDataJSON() as { fmt?: string }).fmt === "pdf");
  const download = page.waitForEvent("download");
  await win.getByRole("button", { name: /^Export/ }).click();
  const [response] = await Promise.all([exportResponse, download]);
  expect(response.ok()).toBe(true);
  const body = response.request().postDataJSON() as { panels: { page_rect?: number[]; link_x?: string }[]; width_in?: number };
  expect(body.panels[0].page_rect).toBeUndefined();
  expect(body.panels[1].page_rect?.[0]).toBeCloseTo(0.6, 6);
  expect(body.panels.map((p) => p.link_x)).toEqual(["A", "A"]);
  expect(body.width_in).toBeGreaterThan(0);
});

test("five panels offer link groups past D: group E rides with the panel, screen and export", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoApp(page);
  for (const [i, name] of ["two-channel.csv", "three-channel.csv", "dataset-a.csv", "dataset-b.csv", "six-channel.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));
    await waitForDatasetCount(page, i + 1);
  }
  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  const datasets = win.locator('button[title^="Click to assign"], button[data-native-title^="Click to assign"]'); // the tooltip layer holds the title while hovered
  for (let i = 0; i < 5; i++) await datasets.nth(i).click();
  await expect(win.getByAltText("figure page preview")).toBeVisible({ timeout: 20_000 });
  await win.locator("[data-slot-index='4']").click();
  const options = await win.getByLabel("Link X group").locator("option").allTextContents();
  expect(options.some((o) => o.endsWith("group E"))).toBe(true);
  await win.getByLabel("Link X group").selectOption("E");
  await win.locator("[data-slot-index='3']").click();
  await win.getByLabel("Link X group").selectOption("E");
  await expect(win.getByAltText("figure page preview")).toBeVisible({ timeout: 20_000 });
  if (process.env.QZ_SHOTS_DIR) await page.screenshot({ path: `${process.env.QZ_SHOTS_DIR}/page-group-e-dialog.png` });
  const exportResponse = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/export/figure-page" && (r.request().postDataJSON() as { fmt?: string; dpi?: number }).fmt === "png" && (r.request().postDataJSON() as { dpi?: number }).dpi === 300); // the preview is a png too, at 90 dpi
  await win.getByLabel("Format", { exact: true }).selectOption("png");
  await win.getByRole("button", { name: /^Export/ }).click();
  const response = await exportResponse;
  expect(response.ok()).toBe(true);
  const body = response.request().postDataJSON() as { panels: { link_x?: string }[] };
  expect(body.panels.map((p) => p.link_x)).toEqual([undefined, undefined, undefined, "E", "E"]);
  if (process.env.QZ_SHOTS_DIR) writeFileSync(`${process.env.QZ_SHOTS_DIR}/page-group-e-export.png`, await response.body());
});
