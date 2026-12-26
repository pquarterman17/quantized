// Redesign step 3.6: one "Export data…" dialog and "Export figure again".
// Real backend, real downloads.

import { readFile } from "node:fs/promises";

import { expect, type Download, type Page, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { clickMenuPath } from "../utils/menu";
import { runPaletteCommand } from "../utils/palette";
import { openFormatDialog } from "../utils/exportView";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Export data" });

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
}

async function exportFromDialog(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const download = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Export", exact: true }).click();
  const file: Download = await download;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

test("Export data writes the chosen thing and says so first @core", async ({ page }) => {
  await load(page);
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await clickMenuPath(page, "Export data…");

  const d = dialog(page);
  const summary = d.getByRole("status", { name: "Summary" });
  await expect(summary).toContainText("Writes two-channel.csv");
  await expect(d.getByRole("radio", { name: "Selected datasets" })).toBeDisabled();

  await d.getByRole("radio", { name: "The graph's curves, as plotted" }).check();
  await expect(summary).toContainText("two-channel_curves.csv");
  const curves = await exportFromDialog(page);
  expect(curves.name).toBe("two-channel_curves.csv");
  expect(curves.bytes.toString("utf8").trim().split("\n").length).toBeGreaterThan(2);

  // The keyboard route opens the same dialog; an old command id opens it on its own preset.
  await page.keyboard.press("Control+Shift+E");
  await expect(d.getByRole("radio", { name: "Worksheet, with its header rows" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);

  await runPaletteCommand(page, "Export HDF5…");
  await expect(d.getByRole("radio", { name: "Active dataset" })).toBeChecked();
  await expect(summary).toContainText("two-channel.h5");
  const h5 = await exportFromDialog(page);
  expect(h5.name).toBe("two-channel.h5");
  expect(h5.bytes.subarray(1, 4).toString("ascii")).toBe("HDF");
});

test("Export figure again repeats the last export without a dialog @core", async ({ page }) => {
  await load(page);
  await openFormatDialog(page, "SVG");
  const settings = page.getByRole("dialog", { name: "Export figure" });
  let download = page.waitForEvent("download");
  await settings.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("two-channel.svg");

  download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Export figure again as SVG" }).click();
  expect((await download).suggestedFilename()).toBe("two-channel.svg");
  await expect(settings).toHaveCount(0);
  await expect(page.getByText("Downloaded two-channel.svg").first()).toBeVisible();
});
