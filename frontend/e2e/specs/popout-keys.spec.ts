// Multi-window plan: keys, scrolling, copying and plot clicks in a desktop window of its own. Each of these once listened
// to, or looked in, the main window only; a simulated second document cannot show that the browser itself plays along.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { plotsFitTheirBoxes } from "../utils/plotsFit";
import { toastPassed } from "../utils/toasts";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });

const watch = (p: Page, errors: string[]) => {
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("pageerror", (e) => errors.push(e.message));
};

test("the Data window out: arrow keys move, a long sheet scrolls to its rows, and Ctrl+C copies the cell", async ({ page, context }) => {
  const errors: string[] = [];
  watch(page, errors);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("Raman_Si_graphite.txt")); // 2000 rows
  await waitForDatasetCount(page, 1);
  await page.locator(".qzk-wl-toolbar").getByRole("button", { name: "Data", exact: true }).click();
  const win = page.locator('[data-wl-window="data"]');
  await expect(win.locator('[role="grid"]')).toBeVisible();
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  watch(popup, errors);
  const grid = popup.locator('[role="grid"]');
  await expect(grid).toBeVisible();

  const row = async () => Number(/row (\d+)/.exec((await popup.getByText(/^Selection .*row \d+/).first().textContent()) ?? "")?.[1]);
  await popup.locator('[role="row"]').nth(3).locator('[role="gridcell"]').first().click();
  await expect.poll(row).toBe(3);
  await popup.keyboard.press("ArrowDown");
  await popup.keyboard.press("ArrowDown");
  await expect.poll(row).toBe(5);

  await popup.keyboard.press("Control+c");
  await expect.poll(() => popup.evaluate(() => navigator.clipboard.readText())).toMatch(/^103\.40/); // row 5, as drawn

  await popup.keyboard.press("Control+End");
  await expect.poll(row).toBe(2000);
  await expect(popup.locator('[role="rowheader"]', { hasText: /^2000$/ })).toBeVisible(); // its rows are drawn, not only the first screenful
  for (const density of ["compact", "regular", "comfy"]) { // no row number is cut off ("20…"), at any density
    const cut = await popup.locator('[role="rowheader"]').evaluateAll((cells, d) => {
      cells[0].ownerDocument.documentElement.setAttribute("data-density", d);
      return cells.filter((c) => c.scrollWidth > c.clientWidth).map((c) => c.textContent);
    }, density);
    expect(cut, density).toEqual([]);
  }
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/keys-data.png` });
  expect(errors).toEqual([]);
});

test("a plot window out: a click selects the curve and a double click opens Plot details there", async ({ page, context }) => {
  const errors: string[] = [];
  watch(page, errors);
  await gotoApp(page);
  const importToastGone = toastPassed(page, "imported 1 file");
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await importToastGone(); // while it is up, the new window's plot is 44 px shorter than it will be
  const out = page.locator(".qzk-wl-frame", { has: page.locator(".u-over") }).getByRole("button", { name: /to its own window/ }).first();
  const [popup] = await Promise.all([context.waitForEvent("page"), out.click()]);
  watch(popup, errors);
  const over = popup.locator(".u-over").first();
  await expect(over).toBeVisible();
  // The new window refits its plot after it is visible; a point sampled before that is off the curve afterwards.
  await plotsFitTheirBoxes(popup);
  // A point of the curve, by its colour: the most saturated pixel near the middle of the plot.
  const at = await popup.locator(".uplot canvas").first().evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const o = c.closest(".uplot")!.querySelector(".u-over")!.getBoundingClientRect();
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    let best = { s: 90, x: -1, y: -1 };
    for (let x = o.width * 0.3; x < o.width * 0.7; x += 1) {
      const d = c.getContext("2d")!.getImageData(Math.round((o.left - r.left + x) * k), Math.round((o.top - r.top) * k), 1, Math.round(o.height * k)).data;
      for (let i = 0; i < d.length; i += 4) {
        const sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
        if (sat > best.s) best = { s: sat, x, y: i / 4 / k };
      }
    }
    return best.x < 0 ? null : { x: best.x, y: best.y };
  });
  expect(at).not.toBeNull();
  await over.click({ position: at! });
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/keys-click.png` });
  await over.dblclick({ position: at! });
  await expect(popup.locator(".qz-dialog", { hasText: "Plot details" })).toBeVisible(); // the window itself is a dialog too
  await expect(page.locator(".qz-dialog")).toHaveCount(0);
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/keys-plot.png` });
  expect(errors).toEqual([]);
});
