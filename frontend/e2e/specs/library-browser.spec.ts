// The Library browser (GUI redesign 5.5): the column keeps the Tree and one
// button opens the whole project in the stage as a sortable, filterable,
// virtualized table with the Tree's selection, menus and Delete.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const selected = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { selectedIds: string[] } } } }).__qz.useApp.getState().selectedIds);

async function twoFiles(page: Page): Promise<void> {
  await gotoApp(page);
  for (const [i, name] of ["dataset-a.csv", "dataset-b.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));
    await waitForDatasetCount(page, i + 1);
  }
}

test("browse, filter, sort, select, delete, undo, Escape @core", async ({ page }) => {
  await twoFiles(page);
  await page.getByRole("button", { name: "Library browser" }).click();
  const browser = page.getByRole("region", { name: "Library browser" });
  await expect(browser.getByLabel("Library details table")).toBeVisible();
  for (const name of ["Name", "Kind", "Technique", "Rows", "Columns", "Modified", "Tags", "Folder"]) {
    await expect(browser.getByRole("columnheader", { name: new RegExp(`^${name}`) })).toBeVisible();
  }

  const sheets = browser.locator("tbody tr[data-ds-id]");
  await expect(sheets).toHaveCount(2);
  await browser.getByRole("columnheader", { name: /^Name/ }).getByRole("button").click();
  await expect(sheets.first()).toContainText("dataset-a.csv");
  await browser.getByRole("columnheader", { name: /^Name/ }).getByRole("button").click();
  await expect(sheets.first()).toContainText("dataset-b.csv");

  await browser.getByLabel("Filter Library browser").fill("dataset-a");
  await expect(sheets).toHaveCount(1);
  await browser.getByLabel("Filter Library browser").fill("");

  await sheets.first().click();
  await sheets.nth(1).click({ modifiers: ["Shift"] });
  await expect.poll(async () => (await selected(page)).length).toBe(2);
  await page.keyboard.press("Delete");
  await expect(sheets).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect(sheets).toHaveCount(2);

  await page.keyboard.press("Escape");
  await expect(browser).toHaveCount(0);
  await expect(page.locator('.qzk-library [data-ds-id]').first()).toBeVisible();
});

test("a thousand datasets stay windowed and scroll @core", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => {
    const { useApp } = (window as unknown as { __qz: { useApp: { setState: (s: object) => void } } }).__qz;
    useApp.setState({
      datasets: Array.from({ length: 1000 }, (_, i) => ({
        id: `d${i}`,
        name: `run-${String(i).padStart(4, "0")}.csv`,
        data: { time: [0, 1], values: [[i], [i + 1]], labels: ["signal"], units: ["V"], metadata: {} },
      })),
    });
  });
  await page.getByRole("button", { name: "Library browser" }).click();
  const browser = page.getByRole("region", { name: "Library browser" });
  const rows = browser.locator("tbody tr[data-lib-row]");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThan(150);
  await browser.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(browser.getByText("run-0999.csv", { exact: true })).toBeVisible();
  expect(await rows.count()).toBeLessThan(150);
});

test("a saved Tiles view opens with the Tree, and the browser on tiles @core", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("qz.libraryViewPrefs", JSON.stringify({ mode: "tiles" })));
  await twoFiles(page);
  await expect(page.getByRole("region", { name: "Library browser" })).toHaveCount(0);
  await expect(page.locator(".qzk-library [data-ds-id]").first()).toBeVisible();
  await page.getByRole("button", { name: "Library browser" }).click();
  await expect(page.getByRole("region", { name: "Library browser" }).getByRole("button", { name: "Tiles" })).toHaveAttribute("aria-pressed", "true");
});

test("names stay readable at 1088 px with both side panels docked @core", async ({ page }) => {
  await page.setViewportSize({ width: 1088, height: 900 });
  await twoFiles(page);
  await page.getByRole("button", { name: "Library browser" }).click();
  const browser = page.getByRole("region", { name: "Library browser" });
  const label = browser.locator("tbody tr[data-ds-id] .qzk-details-label").first();
  await expect(label).toHaveText(/dataset-[ab]\.csv/);
  // Not cut to an ellipsis: the whole name fits its box.
  expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // Nothing spills out of the browser sideways.
  expect(await browser.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("a row dragged onto a folder moves there in one undo step @core", async ({ page }) => {
  await twoFiles(page);
  await page.locator(".qzk-lib-actions").getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "New folder" }).click();
  await expect(page.locator(".qzk-folder-rename")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".qzk-folder-rename")).toHaveCount(0);
  await page.getByRole("button", { name: "Library browser" }).click();
  const browser = page.getByRole("region", { name: "Library browser" });
  const from = (await browser.locator("tbody tr[data-ds-id]").first().boundingBox())!;
  const to = (await browser.locator('tbody tr[data-lib-row^="folder:"]').boundingBox())!;
  const folders = (): Promise<(string | null)[]> =>
    page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { workbooks: { folderId?: string | null }[] } } } }).__qz.useApp.getState().workbooks.map((w) => w.folderId ?? null));
  expect(await folders()).toEqual([null, null]);
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 70, from.y + from.height / 2 + 4, { steps: 3 });
  await page.mouse.move(to.x + 100, to.y + to.height / 2, { steps: 8 });
  await expect(browser.locator("tbody tr.dropinto")).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(async () => (await folders()).filter(Boolean).length).toBe(1);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect.poll(folders).toEqual([null, null]);
  await expect(browser).toBeVisible();
});
