// GUI_REDESIGN_PLAN 3.3: right-click every object in a 700 px high window and
// check no menu row is cut off (every row inside the window, the menu not
// scrolling), and that a menu works from the keyboard (Shift+F10, the Menu key,
// arrows, Escape back to where it came from). Set QZ_MENU_SHOTS=<dir> to also
// save a picture of each menu in the light and dark themes.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";

type App = { getState: () => Record<string, (...a: unknown[]) => unknown> & Record<string, unknown>; setState: (p: unknown) => void };
const app = <T>(page: Page, run: (s: App) => T): Promise<T> =>
  page.evaluate(`(${run.toString()})(window.__qz.useApp)`) as Promise<T>;

const SHOTS = process.env.QZ_MENU_SHOTS;
const menu = (page: Page): Locator => page.locator(".qzk-ctx-root");

/** Every row of the open menu is on screen and the menu does not scroll. */
async function expectWhole(page: Page, name: string): Promise<void> {
  await expect(menu(page), name).toBeVisible();
  const report = await menu(page).evaluate((el) => {
    const rows = [...el.querySelectorAll<HTMLElement>(".qzk-menu-item, .qzk-ctx-swatches")];
    const box = el.getBoundingClientRect();
    return {
      rows: rows.length,
      scrolls: el.scrollHeight > el.clientHeight + 1,
      cut: rows.filter((r) => {
        const b = r.getBoundingClientRect();
        return b.top < 0 || b.bottom > window.innerHeight || b.top < box.top - 1 || b.bottom > box.bottom + 1 || b.height < 18;
      }).map((r) => r.textContent),
    };
  });
  expect(report.rows, name).toBeGreaterThan(0);
  expect(report.scrolls, `${name} scrolls`).toBe(false);
  expect(report.cut, `${name} rows cut off`).toEqual([]);
}

/** Open with `open`, check it is `marker`'s menu and whole, photograph in both themes, close. */
async function check(page: Page, name: string, marker: string, open: () => Promise<void>): Promise<void> {
  for (const theme of SHOTS ? ["dark", "light"] : ["dark"]) {
    await page.evaluate((t) => (window as never as { __qz: { useApp: App } }).__qz.useApp.getState().setTheme(t), theme);
    await open();
    await expectWhole(page, name);
    await expect(menu(page), name).toContainText(marker);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` });
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
  }
}

async function importTwo(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-curves.csv"));
  await waitForDatasetCount(page, 1);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 2);
}

test.use({ viewport: { width: 1280, height: 700 } });

test.describe("context menus at 700 px @core", () => {
  test.beforeEach(async ({ page }) => {
    await classicLayout(page);
    await gotoApp(page);
    await importTwo(page);
  });

  test("plot objects: area, curve, axes, legend row and box, shape, note", async ({ page }) => {
    const over = page.locator(".qzk-stage .u-over");
    await expect(over).toBeVisible();
    await expect.poll(async () => (await over.boundingBox()) !== null).toBe(true);
    const box = (await over.boundingBox())!;
    // linear-ramp is a diagonal: its centre is on the curve, its lower right corner is far from it.
    await check(page, "plot-curve", "Remove from graph", () => over.click({ button: "right" }));
    await check(page, "plot-area", "Graph data", () => page.mouse.click(box.x + box.width - 40, box.y + box.height - 40, { button: "right" }));
    await check(page, "plot-x-axis", "X axis", () => page.mouse.click(box.x + box.width / 2, box.y + box.height + 14, { button: "right" }));
    await check(page, "plot-y-axis", "Y axis", () => page.mouse.click(box.x - 20, box.y + box.height / 2, { button: "right" }));
    const legend = page.locator(".qzk-stage .qzk-legend").first();
    await check(page, "legend-row", "Move to a new legend", () => legend.locator(".it").first().click({ button: "right" }));
    await app(page, (s) => s.getState().setLegendStatic(true)); // a static legend's right-click is the box
    await check(page, "legend-box", "Hide legend", () => legend.click({ button: "right" }));
    await app(page, (s) => s.getState().setLegendStatic(false));

    // A shape, right-clicked where it is drawn: page-pinned, so its place is known.
    await expect(over).toBeVisible();
    await app(page, (s) => {
      s.getState().addShape({ kind: "rect", x1: 0.55, y1: 0.55, x2: 0.75, y2: 0.75, anchor: "page" });
    });
    const stage = (await page.locator(".qzk-stage .u-wrap").first().boundingBox())!;
    await check(page, "shape", "Format shape", () => page.mouse.click(stage.x + stage.width * 0.55, stage.y + stage.height * 0.65, { button: "right" }));

    await app(page, (s) => {
      const st = s.getState();
      const id = st.addAnnotation(0.25, 0.4, "Tc onset");
      st.updateAnnotation(id, { anchor: "page" });
    });
    // The note is canvas text at a page fraction of an inner box: find it with a few probes, then photograph.
    let hit: { x: number; y: number } | null = null;
    for (let fx = 0.22; fx <= 0.36 && !hit; fx += 0.02) {
      for (let fy = 0.3; fy <= 0.5 && !hit; fy += 0.02) {
        const at = { x: stage.x + stage.width * fx, y: stage.y + stage.height * fy };
        await page.mouse.click(at.x, at.y, { button: "right" });
        await expect(menu(page)).toBeVisible();
        if ((await menu(page).innerText()).includes("Format text")) hit = at;
        await page.keyboard.press("Escape");
        await expect(menu(page)).toHaveCount(0);
      }
    }
    expect(hit, "the note was found").not.toBeNull();
    await check(page, "note", "Format text", () => page.mouse.click(hit!.x, hit!.y, { button: "right" }));
  });

  test("window title bar", async ({ page }) => {
    const bar = page.locator(".qzk-plotwin-titlebar").first();
    if ((await bar.count()) === 0) await app(page, (s) => s.getState().createDocumentWindow("plot", s.getState().activeId));
    await check(page, "window-title", "Close window", () => page.locator(".qzk-plotwin-titlebar").first().click({ button: "right", position: { x: 8, y: 8 } }));
  });

  test("Library: row, multi-selection, folder, empty space, trash", async ({ page }) => {
    const rows = page.locator("[data-ds-id]");
    await check(page, "library-row", "Plot in new window", () => rows.first().click({ button: "right" }));
    await app(page, (s) => s.getState().selectIds((s.getState().datasets as unknown as { id: string }[]).map((d) => d.id)));
    await check(page, "library-multi", "Overlay in one graph", () => rows.first().click({ button: "right" }));
    expect(await app(page, (s) => (s.getState().selectedIds as unknown as string[]).length), "right-click keeps the selection").toBe(2);
    await app(page, (s) => s.getState().selectIds([]));
    await app(page, (s) => s.getState().createFolder(null, "Samples"));
    await check(page, "library-folder", "New subfolder", () => page.locator(".qzk-folder-head").first().click({ button: "right" }));
    const tree = (await page.locator(".qzk-library").boundingBox())!;
    await check(page, "library-empty", "Import data", () => page.mouse.click(tree.x + 40, tree.y + tree.height - 90, { button: "right" }));
    await app(page, (s) => {
      s.setState({ confirmRemove: false });
      s.getState().removeDatasets([(s.getState().datasets as unknown as { id: string }[])[1]!.id]);
      s.getState().setTrashOpen(true);
    });
    const row = page.locator(".qz-meta-row", { hasText: "linear-ramp" });
    await check(page, "trash-row", "Restore", () => row.click({ button: "right" }));
  });

  test("keyboard: Shift+F10 and the Menu key open, arrows move, Escape returns", async ({ page }) => {
    for (const key of ["Shift+F10", "ContextMenu"]) {
      const row = page.locator("[data-ds-id]").first();
      await row.focus();
      await page.keyboard.press(key);
      await expectWhole(page, `keyboard row ${key}`);
      const first = await page.evaluate(() => document.activeElement?.textContent ?? "");
      await page.keyboard.press("ArrowDown");
      const second = await page.evaluate(() => document.activeElement?.textContent ?? "");
      expect(second).not.toBe(first);
      await page.keyboard.press("Escape");
      await expect(menu(page)).toHaveCount(0);
      await expect(row).toBeFocused();

      const plot = page.locator(".qzk-stage [role='application']").first();
      await plot.focus();
      await page.keyboard.press(key);
      // From the keyboard it is always the plot's own menu, never whatever curve sits at the centre.
      await expect(page.getByRole("menuitem", { name: /^Copy figure/ })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu(page)).toHaveCount(0);
      await expect(plot).toBeFocused();
    }
  });
});
