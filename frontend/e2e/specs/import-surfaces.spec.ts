// Plan 6.4, the main journeys: a paste is previewed before anything is added,
// and a file no parser knows can be read as text from the problems card. Real
// clipboard, real drop, real backend.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const datasets = (page: Page) => page.locator("[data-ds-id]");

async function paste(page: Page, rows: number): Promise<void> {
  await page.evaluate(
    (n) => navigator.clipboard.writeText(["T (K)\tR (Ohm)", ...Array.from({ length: n }, (_, i) => `${i + 1}\t${(i + 1) * 5}`)].join("\n")),
    rows,
  );
  await page.keyboard.press("Control+v");
}

test("a paste is previewed before it is added; a tiny one goes straight in @core", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoApp(page);
  const dialog = page.getByRole("dialog", { name: "Paste data" });

  await paste(page, 20);
  await expect(dialog).toContainText("20 rows, 2 columns");
  await expect(dialog).toContainText("tab");
  await expect(dialog).toContainText("column names from line 1");
  await expect(dialog.getByRole("columnheader", { name: "R (Ohm)" })).toBeVisible();
  await expect(datasets(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(datasets(page)).toHaveCount(0);

  await paste(page, 20);
  await expect(dialog.getByRole("button", { name: "Import", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await waitForDatasetCount(page, 1);

  await paste(page, 3);
  await waitForDatasetCount(page, 2);
  await expect(dialog).toHaveCount(0);
});

test("a file no parser knows is read as text on request, as one undo step @core", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("import-as-text.lab"));
  const card = page.getByRole("region", { name: "Import problems" });
  await expect(card).toContainText("the format wasn't recognised");
  await expect(datasets(page)).toHaveCount(0);

  await card.getByRole("button", { name: "Try as text" }).click();
  await waitForDatasetCount(page, 1);
  await expect(card).toHaveCount(0);
  await expect(datasets(page).first()).toContainText("import-as-text");
  await page.locator("body").press("Control+z");
  await expect(datasets(page)).toHaveCount(0);
});

test("the problems card is answered and put aside from the keyboard @core", async ({ page }) => {
  await gotoApp(page);
  const card = page.getByRole("region", { name: "Import problems" });
  const rows = card.getByRole("listitem");
  const drop = (name: string) => dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));
  await drop("import-fail-empty.csv");
  await expect(rows).toHaveCount(1);
  await drop("import-fail-header-only.csv");
  await expect(rows).toHaveCount(2);

  // It took focus on appearing (nothing else held it). Escape puts it aside unanswered.
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Show" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(2);

  await rows.first().getByRole("button", { name: "Skip" }).press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByRole("button").first()).toBeFocused();
  await rows.first().getByRole("button", { name: "Skip" }).press("Enter");
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});

test("the first-run hint card does not cover the import sheet at 1088 px @core", async ({ page }) => {
  await page.setViewportSize({ width: 1088, height: 900 });
  await gotoApp(page);
  const hints = page.getByRole("complementary", { name: "Interaction hints" });
  await expect(hints).toBeVisible();
  const picker = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Import with options");
  await page.keyboard.press("Enter");
  await (await picker).setFiles(fixturePath("import-as-text.lab"));
  await expect(page.locator('[data-tool-window="importwizard"]').getByRole("button", { name: "Import", exact: true })).toBeVisible();
  await expect(hints).toBeHidden();
});
