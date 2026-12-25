// The Library row's "+" (GUI_REDESIGN_PLAN 5.5): revealed by hover and by
// keyboard focus, and it adds the row's data to the current graph.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const row = (page: Page, name: string) => page.locator(".qzk-lib-tree [data-ds-id]").filter({ hasText: name });
const curves = (page: Page) =>
  page.evaluate(() => {
    type S = { datasets: { id: string; linkedCurves?: unknown[] }[]; activeId: string };
    const s = (window as unknown as { __qz: { useApp: { getState: () => S } } }).__qz.useApp.getState();
    return s.datasets.find((d) => d.id === s.activeId)?.linkedCurves?.length ?? 0;
  });

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  for (const [i, file] of ["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
    await waitForDatasetCount(page, i + 1);
  }
  await row(page, "dataset-a.csv").dblclick();
}

test.describe("Library row + @core", () => {
  test("is hidden at rest, appears on hover and focus, and adds to the graph", async ({ page }) => {
    await load(page);
    const b = row(page, "dataset-b.csv");
    const plus = b.getByRole("button", { name: "Add dataset-b.csv to current graph" });
    await page.mouse.move(700, 500);
    await expect(plus).toHaveCSS("opacity", "0");
    await b.hover();
    await expect(plus).toHaveCSS("opacity", "1");
    await plus.click();
    await expect.poll(() => curves(page)).toBe(2);
    // By keyboard: Tab from the focused row reaches it.
    await page.mouse.move(700, 500);
    const c = row(page, "dataset-c.csv");
    await c.click();
    const plusC = c.getByRole("button", { name: "Add dataset-c.csv to current graph" });
    for (let i = 0; i < 6 && !(await plusC.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await expect(plusC).toBeFocused();
    await expect(plusC).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await expect.poll(() => curves(page)).toBe(3);
  });
});

test.describe("Library pinned selection bar @core", () => {
  test("selecting rows never moves the list", async ({ page }) => {
    await load(page);
    const tops = () => page.locator(".qzk-lib-tree [data-ds-id]").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    await row(page, "dataset-a.csv").click();
    const before = await tops();
    await row(page, "dataset-b.csv").click({ modifiers: ["Control"] });
    const bar = page.locator(".qzk-multiselect-bar");
    await expect(bar).toBeVisible();
    expect(await tops()).toEqual(before);
    const b = (await bar.boundingBox())!;
    const lib = (await page.locator(".qzk-library").boundingBox())!;
    const trash = (await page.locator(".qzk-lib-trash").boundingBox())!;
    expect(b.y).toBeGreaterThan(lib.y + lib.height / 2);
    expect(b.y + b.height).toBeLessThanOrEqual(trash.y + 0.5);
    await bar.getByRole("button", { name: "Clear" }).click();
    await expect(bar).toHaveCount(0);
    expect(await tops()).toEqual(before);
  });
});

test.describe("Library inline rename @core", () => {
  for (const density of ["compact", "regular", "comfy"]) {
    test(`keeps a dataset row's and a workbook row's height (${density})`, async ({ page }) => {
      await load(page);
      await page.evaluate((d) => document.documentElement.setAttribute("data-density", d), density);
      const boxes = () =>
        page.locator(".qzk-lib-tree > [role='treeitem']").evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().top, el.getBoundingClientRect().height]));
      const rename = async (target: import("@playwright/test").Locator) => {
        await target.focus();
        const before = await boxes();
        await page.keyboard.press("F2");
        await expect(page.locator(".qzk-lib-tree input")).toBeFocused();
        expect(await boxes()).toEqual(before);
        await page.keyboard.press("Escape");
        await expect(page.locator(".qzk-lib-tree input")).toHaveCount(0);
        expect(await boxes()).toEqual(before);
      };
      await rename(row(page, "dataset-b.csv"));
      // A second sheet gives the workbook its own header row.
      await page.evaluate(() => {
        type S = { datasets: { id: string; name: string; workbookId?: string }[]; expandedWorkbookIds: string[] };
        const app = (window as unknown as { __qz: { useApp: { getState: () => S; setState: (p: Partial<S>) => void } } }).__qz.useApp;
        const s = app.getState();
        const [first, second] = s.datasets;
        app.setState({ datasets: s.datasets.map((d) => (d.id === second!.id ? { ...d, workbookId: first!.workbookId } : d)), expandedWorkbookIds: [first!.workbookId!] });
      });
      await rename(page.locator(".qzk-workbook-row").first());
      await rename(row(page, "dataset-b.csv")); // a sheet inside the workbook
    });
  }
});

test("the pinned bar never hides the row just selected @core", async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    type S = { datasets: { id: string; name: string }[]; workbooks: { id: string; name: string }[] };
    const app = (window as unknown as { __qz: { useApp: { getState: () => S; setState: (p: Partial<S>) => void } } }).__qz.useApp;
    const s = app.getState();
    const extra = Array.from({ length: 40 }, (_, i) => ({ ...s.datasets[0]!, id: `x${i}`, name: `extra-${i}.csv`, workbookId: `wx${i}`, linkedCurves: undefined }));
    app.setState({ datasets: [...s.datasets, ...extra], workbooks: [...s.workbooks, ...extra.map((d) => ({ id: d.workbookId, name: d.name }))] });
  });
  await row(page, "dataset-a.csv").click();
  // The lowest row fully above the Trash row, where the bar is about to appear.
  const trashTop = (await page.locator(".qzk-lib-foot").boundingBox())!.y;
  const rows = page.locator(".qzk-lib-tree [data-ds-id]");
  let id = "";
  for (const el of await rows.all()) {
    const box = (await el.boundingBox())!;
    if (box.y + box.height <= trashTop) id = (await el.getAttribute("data-ds-id"))!;
  }
  const last = page.locator(`.qzk-lib-tree [data-ds-id="${id}"]`);
  await last.click({ modifiers: ["Control"] });
  await expect(page.locator(".qzk-multiselect-bar")).toBeVisible();
  await expect.poll(async () => (await last.boundingBox())!.y + (await last.boundingBox())!.height <= (await page.locator(".qzk-lib-foot").boundingBox())!.y + 0.5).toBe(true);
});

test("keyboard moves and arrows keep the focused row above the pinned foot @core", async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    type S = { datasets: { id: string; name: string }[]; workbooks: { id: string; name: string }[] };
    const app = (window as unknown as { __qz: { useApp: { getState: () => S; setState: (p: Partial<S>) => void } } }).__qz.useApp;
    const s = app.getState();
    const extra = Array.from({ length: 40 }, (_, i) => ({ ...s.datasets[0]!, id: `x${i}`, name: `extra-${i}.csv`, workbookId: `wx${i}`, linkedCurves: undefined }));
    app.setState({ datasets: [...s.datasets, ...extra], workbooks: [...s.workbooks, ...extra.map((d) => ({ id: d.workbookId, name: d.name }))] });
  });
  const clear = async () => {
    await expect.poll(() => page.evaluate(() => {
      const focused = document.activeElement!.getBoundingClientRect();
      const foot = document.querySelector(".qzk-lib-foot")!.getBoundingClientRect();
      return focused.bottom <= foot.top + 0.5;
    })).toBe(true);
  };
  // Alt+Down carries the row past the bottom of the panel.
  await row(page, "dataset-a.csv").click();
  for (let i = 0; i < 25; i += 1) await page.keyboard.press("Alt+ArrowDown");
  await clear();
  // With the selection bar up, arrowing down stays clear of it.
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("Escape");
  await page.locator(".qzk-library").evaluate((el) => (el.scrollTop = 0));
  const first = page.locator(".qzk-lib-tree [data-ds-id]").first();
  await first.click();
  await page.locator(".qzk-lib-tree [data-ds-id]").nth(5).click({ modifiers: ["Shift"] });
  await expect(page.locator(".qzk-multiselect-bar")).toBeVisible();
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press("ArrowDown");
    await clear();
  }
});

test("the plotted mark stays clear of the hovered row's + tag, and Clear keeps the keyboard in the list @core", async ({ page }) => {
  await load(page);
  const a = row(page, "dataset-a.csv");
  const resting = (await a.boundingBox())!.height;
  await a.hover();
  expect((await a.boundingBox())!.height).toBe(resting); // nothing wraps to make room
  const mark = (await a.locator(".qzk-plotted-mark").boundingBox())!;
  const tag = (await a.locator(".qzk-tag-add").boundingBox())!;
  expect(mark.x + mark.width).toBeLessThanOrEqual(tag.x);
  await a.click();
  await row(page, "dataset-b.csv").click({ modifiers: ["Control"] });
  await page.locator(".qzk-multiselect-bar").getByRole("button", { name: "Clear" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".qzk-multiselect-bar")).toHaveCount(0);
  await expect(page.locator(".qzk-lib-tree [role='treeitem']:focus")).toHaveCount(1);
});

test("the row's + is a full-size target clear of the controls beside it @core", async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    type S = { datasets: { id: string; workbookId?: string }[] };
    const app = (window as unknown as { __qz: { useApp: { getState: () => S; setState: (p: Partial<S>) => void } } }).__qz.useApp;
    const s = app.getState();
    app.setState({ datasets: s.datasets.map((d, i) => (i === 1 ? { ...d, workbookId: s.datasets[0]!.workbookId } : d)) });
  });
  for (const target of [row(page, "dataset-c.csv"), page.locator(".qzk-workbook-row").first()]) {
    await target.hover();
    const box = async (selector: string) => (await target.locator(selector).first().boundingBox())!;
    const plus = await box(".qzk-add-btn");
    const before = (await target.locator(".qzk-group-caret").count()) ? await box(".qzk-group-caret") : await box(".qzk-menu-btn");
    expect(Math.min(plus.width, plus.height)).toBeGreaterThanOrEqual(24);
    expect(plus.x).toBeGreaterThanOrEqual(before.x + before.width);
  }
  const split = page.locator(".qzk-lib-actions").getByRole("button", { name: "More ways to import" });
  expect((await split.boundingBox())!.width).toBeGreaterThanOrEqual(24);
});
