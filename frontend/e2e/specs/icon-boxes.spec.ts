// The chrome icons are drawings (lib/Icon). Drawing them must not move or resize
// the rows they sit in, and none may be clipped, in either theme, in high
// contrast, or at 100 / 125 / 200 % scaling (the three projects run @core).
// The row heights below were measured on the build that still used characters.

import { expect, test, type Page } from "@playwright/test";

import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";

const ROWS = { titlebar: 38, actionbar: 36, libraryHead: 66, dockTabs: 29, toolHeader: 28 };
const MENU_ROW = 26;

/** Every visible icon is square, not zero, and inside the control that holds it. */
async function iconsFit(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<SVGElement>("svg.qzk-icon")].flatMap((svg) => {
      const box = svg.getBoundingClientRect();
      const host = svg.closest("button, summary, [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]");
      if (!box.width || !host || getComputedStyle(svg).visibility === "hidden") return [];
      const h = host.getBoundingClientRect();
      const inside = box.left >= h.left - 1 && box.right <= h.right + 1 && box.top >= h.top - 1 && box.bottom <= h.bottom + 1;
      return inside && Math.abs(box.width - box.height) < 0.5 ? [] : [`${host.getAttribute("aria-label") ?? host.textContent}: ${box.width}x${box.height} in ${h.width}x${h.height}`];
    }),
  );
}

/** A dropdown arrow takes half an em, the width of the character it replaced, so the buttons beside it do not move.
 *  Compared on the build that still used characters: every Action bar, Library head and status bar control within 0.5 px. */
async function wideCarets(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("span.qzk-caret")].flatMap((caret) => {
      const icon = caret.querySelector("svg.qzk-icon");
      if (!icon || !caret.getBoundingClientRect().width) return [];
      const [w, em] = [caret.getBoundingClientRect().width, icon.getBoundingClientRect().height];
      return Math.abs(w - em / 2) < 0.5 ? [] : [`${caret.parentElement?.getAttribute("aria-label") ?? caret.parentElement?.textContent}: ${w} wide, icon ${em}`];
    }),
  );
}

/** Height, in CSS pixels, of the first element each selector finds. */
async function heights(page: Page, rows: Record<string, string>): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [name, selector] of Object.entries(rows)) out[name] = Math.round((await page.locator(selector).first().boundingBox())!.height);
  return out;
}

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-peaks.csv"));
  await waitForDatasetCount(page, 1);
}

test("window layout: title bar, Action bar, Library head, dock tabs and tool header keep their height @core", async ({ page }) => {
  await load(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Type a command…").fill("Find peaks");
  await page.keyboard.press("Enter");
  await expect(page.locator(".qzk-wl-tabs").first()).toBeVisible();
  const rows = { titlebar: ".qzk-titlebar", actionbar: ".qzk-actionbar", libraryHead: ".qzk-lib-head", dockTabs: ".qzk-wl-tabs", toolHeader: ".qzk-wl-title" };
  expect(await heights(page, rows)).toEqual(ROWS);
  expect(await page.locator(".qzk-actionbar .qzk-caret").count()).toBeGreaterThan(3);
  expect(await wideCarets(page)).toEqual([]);

  await page.getByRole("menubar").getByRole("menuitem", { name: "View", exact: true }).click();
  const menu = page.getByRole("menu", { name: "View", exact: true });
  await expect(menu.getByRole("menuitemcheckbox", { checked: true }).first()).toBeVisible();
  const row = await menu.getByRole("menuitemcheckbox", { checked: true }).first().boundingBox();
  expect(Math.round(row!.height)).toBe(MENU_ROW);
  expect(await iconsFit(page)).toEqual([]);
});

for (const [name, media, theme] of [
  ["dark", {}, "dark"],
  ["light", {}, "light"],
  ["more contrast", { contrast: "more" }, "dark"],
  ["forced colours", { forcedColors: "active" }, "dark"],
] as const) {
  test(`no chrome icon is clipped: ${name} @core`, async ({ page }) => {
    await page.emulateMedia(media);
    await classicLayout(page);
    await load(page);
    await page.evaluate((t) => (window as unknown as { __qz: { useApp: { getState: () => { setTheme: (v: string) => void } } } }).__qz.useApp.getState().setTheme(t), theme);
    const icons = page.locator("svg.qzk-icon");
    await expect(icons.first()).toBeVisible();
    expect(await iconsFit(page)).toEqual([]);
  });
}
