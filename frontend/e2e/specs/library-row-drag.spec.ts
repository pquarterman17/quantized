// The Library row drag with REAL pointer events (GUI_REDESIGN_PLAN 5.5,
// decision 7): press anywhere on a row, move, release. What jsdom cannot show:
// that a native drag starts from the row body, never from a click, a jittering
// double-click or a row control, and that the insertion line sits where the
// row lands.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount, newFolder } from "../utils/harness";
import { openTiles } from "../utils/libraryBrowser";

interface Snapshot {
  datasets: { id: string; name: string }[];
  selectedIds: string[];
  history: { label: string }[];
  activeDrag: unknown;
}
const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => Snapshot } } }).__qz.useApp.getState();
    return { datasets: s.datasets.map((d) => ({ id: d.id, name: d.name })), selectedIds: s.selectedIds, history: s.history.map((h) => ({ label: h.label })), activeDrag: s.activeDrag };
  });

const row = (page: Page, name: string): Locator => page.locator(".qzk-lib-tree [data-ds-id]").filter({ hasText: name });
const rowNames = (page: Page): Promise<string[]> => page.locator(".qzk-lib-tree [data-ds-id] .qzk-ds-name").allTextContents();

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  for (const [i, file] of ["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
    await waitForDatasetCount(page, i + 1);
  }
}

/** Press on `from` (its name) and move to `at` px from the top of `to`. */
async function dragOver(page: Page, from: Locator, to: Locator, at: number): Promise<void> {
  const a = (await from.locator(".qzk-ds-name").boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 6, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 30, a.y + a.height / 2 + 8, { steps: 4 });
  await page.mouse.move(b.x + 60, b.y + at, { steps: 6 });
  // Chromium sends `dragenter` but no `dragover` for a move that enters another element, and a
  // folder's icon ends near here: two moves could each enter one. The third stays in its element.
  await page.mouse.move(b.x + 62, b.y + at);
  await page.mouse.move(b.x + 63, b.y + at);
}

test.describe("Library whole-row drag @core", () => {
  test("the line marks the landing place, and the drop is one undo step", async ({ page }) => {
    await load(page);
    expect(await rowNames(page)).toEqual(["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"]);
    const target = row(page, "dataset-a.csv");
    await dragOver(page, row(page, "dataset-c.csv"), target, 4);
    await expect(page.locator(".qzk-drop-label")).toHaveText("Place before dataset-a.csv");
    const line = (await page.locator(".qzk-insert-line").boundingBox())!;
    const box = (await target.boundingBox())!;
    expect(Math.abs(line.y + 1 - box.y)).toBeLessThanOrEqual(1.5);
    const before = (await snapshot(page)).history.length;
    await page.mouse.up();
    await expect.poll(() => rowNames(page)).toEqual(["dataset-c.csv", "dataset-a.csv", "dataset-b.csv"]);
    await expect(page.locator(".qzk-insert-line")).toHaveCount(0);
    const after = await snapshot(page);
    expect(after.history.length).toBe(before + 1);
    expect(after.activeDrag).toBeNull();
  });

  test("a workbook goes into a folder and out again", async ({ page }) => {
    await load(page);
    await newFolder(page);
    await page.locator(".qzk-folder-rename").fill("Kept");
    await page.keyboard.press("Enter");
    const folder = page.locator(".qzk-folder-head:not(.qzk-workbook-row)").filter({ hasText: "Kept" });
    const source = row(page, "dataset-b.csv");
    await dragOver(page, source, folder, (await folder.boundingBox())!.height / 2);
    await expect(page.locator(".qzk-drop-label")).toHaveText("Move inside Kept");
    await page.mouse.up();
    await expect(source).toHaveAttribute("aria-level", "2");
    // Out: onto the strip under the rows.
    const a = (await source.locator(".qzk-ds-name").boundingBox())!;
    await page.mouse.move(a.x + 6, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + 30, { steps: 5 });
    const strip = page.locator(".qzk-lib-root-drop.active");
    await expect(strip).toBeVisible();
    const s = (await strip.boundingBox())!;
    await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2, { steps: 5 });
    await page.mouse.move(s.x + s.width / 2 + 2, s.y + s.height / 2);
    await page.mouse.up();
    await expect(source).toHaveAttribute("aria-level", "1");
    await expect(page.locator(".qzk-lib-root-drop.active")).toHaveCount(0);
  });

  test("a multi-selection travels together", async ({ page }) => {
    await load(page);
    await row(page, "dataset-b.csv").click();
    await row(page, "dataset-c.csv").click({ modifiers: ["Control"] });
    expect((await snapshot(page)).selectedIds).toHaveLength(2);
    await dragOver(page, row(page, "dataset-c.csv"), row(page, "dataset-a.csv"), 4);
    await expect(page.locator(".qzk-drop-label")).toHaveText("Place 2 items before dataset-a.csv");
    await page.mouse.up();
    await expect.poll(() => rowNames(page)).toEqual(["dataset-b.csv", "dataset-c.csv", "dataset-a.csv"]);
  });

  for (const names of [["dataset-c.csv"], ["dataset-b.csv", "dataset-c.csv"]]) {
    test(`${names.length} row(s) dropped on a folder tile move into it`, async ({ page }) => {
      await load(page);
      const folder = await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { createFolder: (p: null, n: string) => string } } } }).__qz.useApp.getState().createFolder(null, "Bin"));
      await openTiles(page);
      for (const [i, name] of names.entries()) await row(page, name).click({ modifiers: i ? ["Control"] : [] });
      await page.getByRole("button", { name: "Project", exact: true }).last().click();
      const tile = page.locator(`[data-library-tile="folder:${folder}"]`);
      await dragOver(page, row(page, "dataset-c.csv"), tile, 60);
      await expect(tile).toHaveClass(/dropinto/);
      const before = (await snapshot(page)).history.length;
      await page.mouse.up();
      for (const name of names) await expect(page.locator("[data-library-tile]").filter({ hasText: name })).toHaveCount(0);
      expect((await snapshot(page)).history.length).toBe(before + 1);
    });
  }

  test("clicks, a jittery double-click and row controls never start a drag", async ({ page }) => {
    await load(page);
    await page.evaluate(() => {
      (window as unknown as { drags: number }).drags = 0;
      document.addEventListener("dragstart", (e) => {
        if (!e.defaultPrevented) (window as unknown as { drags: number }).drags += 1;
      });
    });
    const drags = () => page.evaluate(() => (window as unknown as { drags: number }).drags);
    const b = row(page, "dataset-b.csv");
    await b.click();
    expect((await snapshot(page)).selectedIds).toHaveLength(1);
    const box = (await b.locator(".qzk-ds-name").boundingBox())!;
    for (let i = 0; i < 2; i += 1) {
      await page.mouse.move(box.x + 8, box.y + box.height / 2);
      await page.mouse.down({ clickCount: i + 1 });
      await page.mouse.move(box.x + 9, box.y + box.height / 2 + 1);
      await page.mouse.up({ clickCount: i + 1 });
    }
    // A press on a control that wanders off it: still no drag.
    await b.hover();
    for (const control of [".qzk-menu-btn", ".qzk-ds-preview-btn", ".qzk-tag-add"]) {
      await b.hover();
      const c = (await b.locator(control).boundingBox())!;
      await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
      await page.mouse.down();
      await page.mouse.move(c.x + 60, c.y + 60, { steps: 6 });
      await page.mouse.up();
    }
    expect(await drags()).toBe(0);
    expect(await rowNames(page)).toEqual(["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"]);
    // The rename box takes a mouse selection.
    await b.click();
    await page.keyboard.press("F2");
    const box2 = page.getByRole("textbox", { name: 'Rename "dataset-b.csv"' });
    await expect(box2).toBeFocused();
    await expect(page.locator(".qzk-lib-tree [data-ds-id]:has(input.qzk-ds-name)")).toHaveAttribute("draggable", "false");
  });

  test("Alt+Up moves the focused row", async ({ page }) => {
    await load(page);
    await row(page, "dataset-c.csv").click();
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(() => rowNames(page)).toEqual(["dataset-a.csv", "dataset-c.csv", "dataset-b.csv"]);
    await expect(row(page, "dataset-c.csv")).toBeFocused();
  });
});

test.describe("Library row onto the main plot (UX-010) @core", () => {
  type Graph = { datasets: { id: string; linkedCurves?: unknown[] }[]; activeId: string; history: unknown[] };
  const graph = (page: Page) =>
    page.evaluate(() => {
      const s = (window as unknown as { __qz: { useApp: { getState: () => Graph } } }).__qz.useApp.getState();
      return { curves: s.datasets.find((d) => d.id === s.activeId)?.linkedCurves?.length ?? 0, steps: s.history.length };
    });
  const over = async (page: Page, source: string, target: Locator) => {
    await expect(target).toBeVisible();
    const b = (await target.boundingBox())!;
    await dragOver(page, row(page, source), target, b.height / 2);
  };

  test("adds the data, highlighted during the drag, as one undo step", async ({ page }) => {
    await load(page);
    await row(page, "dataset-a.csv").dblclick();
    const before = await graph(page);
    await over(page, "dataset-b.csv", page.locator(".qzk-wl-body[data-graph-drop]"));
    await expect(page.locator(".qzk-graph-drop-add, .dropping-add").first()).toBeVisible();
    await page.mouse.up();
    await expect.poll(async () => (await graph(page)).curves).toBeGreaterThanOrEqual(2);
    expect((await graph(page)).steps).toBe(before.steps + 1);
    await expect(page.locator(".qzk-graph-drop-add")).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await graph(page)).curves).toBe(0);
  });

  test("adds in a view the plot does not take itself (stacked panels)", async ({ page }) => {
    await load(page);
    await row(page, "dataset-a.csv").dblclick();
    await page.evaluate(() => (window as unknown as { __qz: { useApp: { setState: (s: unknown) => void } } }).__qz.useApp.setState({ polarMode: true }));
    await expect(page.locator(".u-over")).toHaveCount(0);
    await over(page, "dataset-b.csv", page.locator(".qzk-wl-body[data-graph-drop]"));
    await expect(page.locator(".qzk-stage-drop")).toHaveText("+ Add as curves");
    await page.mouse.up();
    await expect.poll(async () => (await graph(page)).curves).toBeGreaterThanOrEqual(2);
    await expect(page.locator(".qzk-stage-drop")).toHaveCount(0);
  });

  test("on the graph's own data says it is already there", async ({ page }) => {
    await load(page);
    await row(page, "dataset-a.csv").dblclick();
    await over(page, "dataset-a.csv", page.locator(".qzk-wl-body[data-graph-drop]"));
    await page.mouse.up();
    await expect(page.getByText("That data is already on the graph.")).toBeVisible();
    expect((await graph(page)).curves).toBe(0);
  });
});
