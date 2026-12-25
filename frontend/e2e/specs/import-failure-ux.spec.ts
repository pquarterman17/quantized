// A failed import says WHICH file and WHY on ONE card (plan 6.4; UX audit 8,
// lane UX8-H), with the answers that apply, and the Import with options shows
// the file's own lines even when the backend cannot preview it. Real drops + a
// real backend parse: the reasons come from the actual parsers' messages, which
// jsdom tests can only paraphrase.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp } from "../utils/harness";

const drop = (page: Page, name: string) => dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));

test("three failed files are one card naming each reason, and no toasts @core", async ({ page }) => {
  await gotoApp(page);
  const card = page.getByRole("region", { name: "Import problems" });
  const row = (name: string) => card.getByRole("listitem", { name });

  await drop(page, "import-fail-empty.csv");
  await expect(row("import-fail-empty.csv")).toContainText("the file is empty");
  // One batch at a time: wait for each row, or the next drop meets the running import.
  await drop(page, "import-fail-header-only.csv");
  await expect(row("import-fail-header-only.csv")).toBeVisible();
  await drop(page, "import-fail-comma-decimal.csv");
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("alert")).toContainText("3 files couldn't be imported");
  await expect(row("import-fail-header-only.csv")).toContainText("has a header but no data rows");
  await expect(page.locator(".qzk-toast-alerts [role=alert]")).toHaveCount(0);

  const eu = row("import-fail-comma-decimal.csv");
  await expect(eu).toContainText("commas could be decimals or thousands separators");

  // Skip is reachable by keyboard and answers one file only.
  await row("import-fail-empty.csv").getByRole("button", { name: "Skip" }).press("Enter");
  await expect(card.getByRole("listitem")).toHaveCount(2);

  // The wizard opens on that file and shows its lines although the preview
  // request is refused (the comma is ambiguous in every column).
  await eu.getByRole("button", { name: "Import with options…" }).click();
  const wizard = page.locator(".qzk-win").filter({ has: page.getByText("Import with options", { exact: true }) });
  await expect(wizard.getByText(/pick the decimal separator/)).toBeVisible();
  const lines = wizard.locator("[data-raw-line]");
  await expect(lines).toHaveCount(4);
  await expect(lines.nth(1)).toHaveText(/^2\s*2,000;3,500$/);
  await expect(lines.nth(1).locator("[data-delim]")).toHaveText(";");
  await expect(wizard.getByLabel("Header line")).toHaveValue("1");
  await expect(wizard.getByLabel("Data start line")).toHaveValue("2");

  // Choosing Comma is the fix the headline named: the preview arrives. The
  // Import button sits in the sheet's sticky footer, on screen without scrolling.
  await wizard.getByLabel("Decimal separator").selectOption(",");
  await expect(wizard.getByText("Read with a decimal comma: T, R.")).toBeVisible();
  const go = wizard.getByRole("button", { name: "Import", exact: true });
  await expect(go).toBeEnabled();
  await expect(go).toBeInViewport();
  await go.click();

  // Importing it takes its row off the card.
  await expect(card.getByRole("listitem")).toHaveCount(1);
  await card.getByRole("button", { name: "Skip" }).click();
  await expect(card).toHaveCount(0);
});
