// The Library's Delete model (GUI_REDESIGN_PLAN 3.5) and its F2 / New folder flows (1.3), in a real browser:
// delete by key with no dialog, Undo from the toast, Restore from the Trash row, and rename on the focused item.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const trashRow = (page: Page) => page.locator(".qzk-lib-trash");

async function load(page: Page, names: string[]): Promise<void> {
  await gotoApp(page);
  for (const [i, name] of names.entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));
    await waitForDatasetCount(page, i + 1);
  }
}

test.describe("Library delete and rename @core", () => {
  test("Delete key: no dialog, Undo, then delete again and Restore from the Trash", async ({ page }) => {
    await load(page, ["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"]);
    const rows = page.locator("[data-ds-id]");

    await rows.nth(1).focus();
    await page.keyboard.press("Delete");
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trashRow(page)).toContainText("1");
    await page.getByRole("button", { name: "Undo", exact: true }).last().click();
    await expect(rows).toHaveCount(3);
    await expect(trashRow(page)).toContainText("0");

    // Three at once, one undo step.
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ["Control"] });
    await rows.nth(2).click({ modifiers: ["Control"] });
    await page.keyboard.press("Delete");
    await expect(rows).toHaveCount(0);
    await expect(trashRow(page)).toContainText("3");
    await page.keyboard.press("Control+z");
    await expect(rows).toHaveCount(3);

    // Undo brought the three-row selection back: a plain click narrows it to one.
    await rows.filter({ hasText: "dataset-b.csv" }).click();
    await rows.filter({ hasText: "dataset-b.csv" }).focus();
    await page.keyboard.press("Delete");
    await expect(rows).toHaveCount(2);
    await trashRow(page).click();
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("dataset-b.csv"); // back where it was
  });

  test("New folder opens in rename mode, F2 renames the focused folder, Escape in the filter clears it", async ({ page }) => {
    await load(page, ["dataset-a.csv"]);
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    const box = page.locator(".qzk-folder-rename");
    await expect(box).toBeFocused();
    await page.keyboard.type("Runs"); // the name is selected: typing replaces it
    await page.keyboard.press("Enter");
    const folder = page.getByRole("treeitem").filter({ hasText: "Runs" });
    await expect(folder).toBeVisible();

    await folder.focus();
    await page.keyboard.press("F2");
    await expect(box).toHaveValue("Runs");
    await page.keyboard.press("Escape");

    const filter = page.getByRole("textbox", { name: "Filter library" });
    await filter.fill("data");
    await filter.press("Escape");
    await expect(filter).toHaveValue("");
    await filter.press("Escape");
    await expect(filter).not.toBeFocused();
  });
});
