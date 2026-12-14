// Pin one panel free on a grid page and put the panels in link groups, in a real browser: the export request carries the pinned
// panel's rect and the other panel's cell, the link groups ride with the panels, and the window draws both to scale.

import { mkdir } from "node:fs/promises";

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
  const datasets = win.locator('button[title^="Click to assign"]');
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
  await mkdir("../.claude/shots", { recursive: true });
  await page.screenshot({ path: "../.claude/shots/page-pin-link-dialog.png" });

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
