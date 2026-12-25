// The window layout's Action bar and title bars in a real browser (GUI redesign 4.1 and 4.2): what jsdom has no layout
// to check. Focus moving between graphs moves neither plot nor bar; the bar keeps one height and its pinned controls at
// every width and set; every control is on screen or in More; F6 reaches the bar; Maximize covers the desk and back.

import { expect, type Page, test } from "@playwright/test";

import { actionBar, pickInWindow, pickLayout } from "../utils/actionBar";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type Qz = { __qz: { useApp: { getState: () => { plotWindows: { id: string; kind: string }[]; focusedWindowId: string; stackMode: boolean; polarMode: boolean; statMode: boolean; setDensity: (d: string) => void } } } };
const state = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as Qz).__qz.useApp.getState();
  return { windows: s.plotWindows.map((w) => ({ id: w.id, kind: w.kind })), focused: s.focusedWindowId, view: [s.stackMode, s.polarMode, s.statMode] };
});

async function start(page: Page, file = "three-channel.csv"): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
}

const rects = (page: Page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll<HTMLElement>("[data-wl-window^='plot:']")].map((f) => {
    const r = f.querySelector(".u-over")?.getBoundingClientRect();
    return [f.dataset.wlWindow, r && [r.x, r.y, r.width, r.height].map(Math.round)];
  }),
));

test("moving focus between two graphs moves neither plot, and the bar follows @core", async ({ page }) => {
  await start(page);
  await runPaletteCommand(page, "New graph window");
  await pickLayout(page, "Dock all");
  await expect(page.locator("[data-wl-window^='plot:'] .u-over")).toHaveCount(2);
  const [a, b] = (await state(page)).windows.map((w) => w.id);
  const title = (id: string) => page.locator(`[data-wl-window="plot:${id}"] .qzk-wl-title-text`);
  const focus = async (id: string) => {
    await title(id).click();
    await expect.poll(async () => (await state(page)).focused).toBe(id);
    await expect(page.locator(`[data-wl-window="plot:${id}"]`)).toHaveClass(/focused/);
    await expect(page.getByTestId("bar-target")).toHaveText((await title(id).textContent())!.trim());
    await expect(page.locator("[data-wl-window^='plot:'] .u-over")).toHaveCount(2);
  };
  await focus(a);
  const at = await rects(page);
  const undo = await actionBar(page).getByRole("button", { name: "Pan" }).boundingBox();
  await focus(b);
  await expect.poll(() => rects(page)).toEqual(at);
  await focus(a);
  await expect.poll(() => rects(page)).toEqual(at);
  expect(await actionBar(page).getByRole("button", { name: "Pan" }).boundingBox()).toEqual(undo);
});

test("the bar is in all four views, and Escape goes back to Overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  const bar = actionBar(page);
  for (const [name, i] of [["Stacked", 0], ["Polar", 1], ["Statistics", 2]] as const) {
    await bar.getByRole("button", { name, exact: true }).click();
    await expect.poll(async () => (await state(page)).view[i]).toBe(true);
    await expect(bar.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(bar.getByRole("button", { name: "Export figure…" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await state(page)).view).toEqual([false, false, false]);
  }
  await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
});

test("every control is on screen or in More, and the pinned ones always are, for each set and density", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, "grid-map-xyz.csv");
  const check = async (label: string, pinned: string[]) => {
    for (const density of ["compact", "comfy"]) {
      await page.evaluate((d) => (window as unknown as Qz).__qz.useApp.getState().setDensity(d), density);
      for (const width of [1440, 1100, 900]) {
        await page.setViewportSize({ width, height: 700 });
        await page.waitForTimeout(150); // the bar re-measures on resize
        const got = await actionBar(page).evaluate((bar) => {
          const edge = bar.getBoundingClientRect();
          const name = (b: Element) => b.getAttribute("aria-label") ?? "";
          const all = [...bar.querySelectorAll<HTMLElement>("button, select, input")];
          const shown = all.filter((b) => getComputedStyle(b).visibility !== "hidden");
          return {
            height: edge.height,
            cut: shown.filter((b) => { const r = b.getBoundingClientRect(); return r.left < edge.left - 0.5 || r.right > edge.right + 0.5; }).map(name),
            shown: shown.map(name),
            more: shown.some((b) => name(b) === "More tools"),
            hidden: all.length > shown.length,
          };
        });
        const where = `${label} ${density} ${width}`;
        expect(got.cut, where).toEqual([]);
        expect(Math.round(got.height), where).toBe(35); // 36 px with its rule, whatever the density
        for (const p of pinned) expect(got.shown, where).toContain(p);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await check("graph", ["Pointer", "Zoom", "Pan", "Data cursor", "Fit", "Copy figure", "Export figure…", "Layout"]);
  await runPaletteCommand(page, "Open map in window");
  await expect(actionBar(page).getByRole("button", { name: "Integration box" })).toBeVisible();
  await check("map", ["Integration box", "3-D view", "Copy figure", "Export map…", "Layout"]);
  await runPaletteCommand(page, "Open worksheet in window");
  await expect(actionBar(page).getByRole("textbox", { name: "Formula" })).toBeVisible();
  await check("worksheet", ["Formula", "Plot selection", "Copy rows", "Export worksheet…", "Layout"]);
});

test("a control that does not fit is in More under its own name", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 700 });
  await start(page);
  const bar = actionBar(page);
  await expect(bar.getByRole("button", { name: "Log X" })).toBeHidden();
  await bar.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Log Y" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { yScale: string } } } }).__qz.useApp.getState().yScale)).toBe("log");
});

test("F6 reaches the bar, arrows walk it, and a window's menu docks it from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  await page.locator(".qzk-wl-title").first().focus();
  await expect.poll(async () => {
    await page.keyboard.press("F6");
    return page.evaluate(() => Boolean(document.activeElement?.closest(".qzk-actionbar")));
  }).toBe(true);
  await page.keyboard.press("End");
  await expect(actionBar(page).getByRole("button", { name: "Layout" })).toBeFocused();
  // Style: from its title bar, Tab to the window menu, Enter, down to "Dock left", Enter.
  const style = page.locator('[data-wl-window="style"]');
  await style.locator(".qzk-wl-title").focus();
  await page.keyboard.press("Tab");
  await expect(style.locator("[data-wl-menu]")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-slot="left"] [data-wl-window="style"]')).toBeVisible();
});

test("double-click maximizes a docked graph over the desk and back to the same place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  const win = page.locator("[data-wl-window^='plot:']").first();
  const before = await win.boundingBox();
  await win.locator(".qzk-wl-title-text").dblclick();
  const desk = (await page.locator(".qzk-wl-desk").boundingBox())!;
  await expect.poll(async () => Math.round((await win.boundingBox())!.width)).toBe(Math.round(desk.width));
  await win.getByRole("button", { name: /^Restore / }).click();
  await expect.poll(() => win.boundingBox()).toEqual(before);
  await pickInWindow(win, "Float");
  await expect(page.locator(".qzk-plotwin")).toBeVisible();
  await expect(page.locator(".qzk-plotwin .qzk-plotwin-titlebar button")).toHaveCount(3);
});

test("the status bar shows the cursor over a graph and undoes the last edit; nothing on the right is pushed off", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await start(page);
  await actionBar(page).getByRole("button", { name: "Log Y" }).click();
  await expect(actionBar(page).getByRole("button", { name: "Log Y" })).toHaveAttribute("aria-pressed", "true");
  const plot = page.locator(".qzk-stage .u-over");
  await expect.poll(() => plot.boundingBox()).not.toBeNull(); // the plot is rebuilt for the new scale
  const over = (await plot.boundingBox())!;
  await page.mouse.move(over.x + over.width * 0.4, over.y + over.height * 0.5);
  await expect(page.getByTestId("status-cursor")).toHaveText(/^x \S+ s, y \S+ · (Alpha|Beta|Gamma)$/);
  const bell = (await page.getByRole("button", { name: /^Notifications/ }).boundingBox())!;
  expect(bell.x + bell.width).toBeLessThanOrEqual(1100);
  await page.locator(".qzk-statusbar").getByRole("button", { name: "Undo last edit" }).click();
  await expect(actionBar(page).getByRole("button", { name: "Log Y" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("status-cursor")).toHaveCount(0);
});
