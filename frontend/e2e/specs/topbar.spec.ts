// The merged top bar (GUI redesign 4.6): app mark, menu titles, project name,
// search and panel buttons in one 38 px row. jsdom has no layout, so the fit
// gate lives here, in both layouts and (tagged @core) at 100/125/200 %.

import { expect, type Page, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";

const NAME = "A very long project name for the cryostat magnetometry run of sample 17, second cooldown.dwk";
const MENUS = ["File", "Edit", "Data", "Plot", "Analyze", "View", "Window", "Help"];

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate((name) => {
    const w = window as unknown as { __qz: { useApp: { setState: (s: object) => void } } };
    w.__qz.useApp.setState({ browserFileName: name, projectDirty: true });
  }, NAME);
  await expect(page.locator(".qzk-project > .nm")).toHaveText(NAME);
}

/** Everything wrong with the row, as sentences (empty = it fits). */
const problems = (page: Page) =>
  page.evaluate((menus) => {
    const bad: string[] = [];
    const bar = document.querySelector(".qzk-titlebar")!.getBoundingClientRect();
    if (Math.round(bar.height) !== 38) bad.push(`bar is ${bar.height} px high`);
    if (bar.width > window.innerWidth) bad.push(`bar is ${bar.width} px wide in ${window.innerWidth}`);
    const titles = [...document.querySelectorAll<HTMLElement>('.qzk-titlebar [role="menubar"] > button')];
    if (titles.map((t) => t.textContent).join() !== menus.join()) bad.push("menu titles differ");
    const parts = [
      document.querySelector<HTMLElement>(".qzk-brand")!,
      ...titles,
      document.querySelector<HTMLElement>(".qzk-project")!,
      document.querySelector<HTMLElement>(".qzk-search")!,
      ...document.querySelectorAll<HTMLElement>(".qzk-tbar-right button"),
    ];
    let edge = 0;
    for (const el of parts) {
      const r = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") ?? el.className;
      if (r.left < edge - 0.5) bad.push(`${name} overlaps by ${edge - r.left} px`);
      if (r.right > window.innerWidth + 0.5 || r.top < bar.top || r.bottom > bar.bottom) bad.push(`${name} is outside the row`);
      if (el.tagName === "BUTTON" && el.scrollWidth > el.clientWidth + 1) bad.push(`${name} is clipped`);
      edge = r.right;
    }
    const nm = document.querySelector(".qzk-project > .nm")!.getBoundingClientRect();
    if (nm.width < 100) bad.push(`project name has only ${nm.width} px`);
    const dot = document.querySelector(".qzk-project-dirty")!.getBoundingClientRect();
    const project = document.querySelector(".qzk-project")!.getBoundingClientRect();
    if (dot.width === 0 || dot.right > project.right + 0.5) bad.push("unsaved dot is clipped");
    return bad;
  }, MENUS);

for (const layout of ["windows", "classic"]) {
  test(`one 38 px row holds everything, ${layout} layout @core`, async ({ page }) => {
    if (layout === "classic") await classicLayout(page);
    await load(page);
    await expect(page.locator(".qzk-titlebar > .qzk-menubar")).toBeVisible();
    for (const size of [{ width: 1360, height: 900 }, { width: 1088, height: 720 }, { width: 820, height: 700 }]) {
      await page.setViewportSize(size);
      for (const density of ["regular", "comfy"]) {
        await page.evaluate((d) => (window as unknown as { __qz: { useApp: { getState: () => { setDensity: (d: string) => void } } } }).__qz.useApp.getState().setDensity(d), density);
        await expect.poll(() => problems(page), `${size.width} px, ${density}`).toEqual([]);
      }
      // The search box is an icon below 1000 px, under the same accessible name.
      const search = page.getByRole("button", { name: /Search/ });
      await expect(search).toBeVisible();
      const width = (await search.boundingBox())!.width;
      if (size.width < 1000) expect(width).toBeLessThan(50);
      else expect(width).toBeGreaterThan(100);
    }
  });
}

test("the row is walked by keyboard, and claims no drag region of its own @core", async ({ page }) => {
  await load(page);
  const title = (name: string) => page.getByRole("menuitem", { name, exact: true });
  await page.keyboard.press("F10");
  await expect(title("File")).toBeFocused();
  for (const name of [...MENUS.slice(1), "File"]) {
    await page.keyboard.press("ArrowRight");
    await expect(title(name)).toBeFocused();
  }
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menu")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(title("File")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /Search/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Calculators" })).toBeFocused();
  // The desktop shell keeps its native window frame (drag, double-click to maximise).
  await expect(page.locator("[data-tauri-drag-region]")).toHaveCount(0);
});

test("Preferences restores the separate menu bar, and it survives a reload", async ({ page }) => {
  await gotoApp(page);
  await page.keyboard.press("Control+,");
  const dialog = page.getByRole("dialog", { name: "Preferences" });
  await dialog.getByRole("switch", { name: "Separate menu bar" }).click();
  await expect(page.locator(".qzk-app > .qzk-menubar")).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const [bar, menus] = await Promise.all([page.locator(".qzk-titlebar").boundingBox(), page.locator(".qzk-menubar").boundingBox()]);
    expect([bar!.y, bar!.height, menus!.y, menus!.height]).toEqual([0, 38, 38, 30]);
    if (i === 0) {
      await page.reload();
      await expect(page.locator(".qzk-app > .qzk-menubar")).toBeVisible();
    }
  }
});
