// Multi-window plan, step 4, through the REAL buttons (no harness): a tool and the Style window move out to a desktop
// window of their own (`window.open("")`), keep what was typed there, follow the theme, open a menu, a tooltip and a
// dialog there, survive the window being closed with a dialog up, and come back where they were.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { clickToClose } from "../utils/popup";

const SHOTS = process.env.QZ_SHOTS_DIR;

test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over, .qzk-wl-frame .u-over").first()).toBeVisible();
}

test("a tool moves out, works there, survives a dialog and the window closing, and comes back", async ({ page, context }) => {
  const errors: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  };
  watch(page, "main");
  await ready(page);
  await runPaletteCommand(page, "Find peaks…");
  const layoutWindow = page.locator('[data-wl-window="tool:peaks"], [data-tool-window="peaks"]').first();
  await expect(layoutWindow).toBeVisible();

  // Out through the title-bar button (a user gesture, so the window is allowed).
  const [popup] = await Promise.all([context.waitForEvent("page"), layoutWindow.getByRole("button", { name: /to its own window/ }).click()]);
  watch(popup, "popup");
  await popup.waitForSelector(".qzk-win-popped");
  // it opened at about the size the tool has on screen: no less than 480 x 360, no more than the screen
  const [iw, ih] = await popup.evaluate(() => [innerWidth, innerHeight]);
  expect(iw).toBeGreaterThanOrEqual(470);
  expect(ih).toBeGreaterThanOrEqual(340);
  await popup.setViewportSize({ width: 760, height: 720 });
  await expect(page.locator('[data-wl-window="tool:peaks"]')).toHaveCount(0); // the layout window stepped aside
  expect(await popup.title()).toMatch(/peaks/i);

  // What is typed there stays: a field in the tool, then the whole round trip.
  const field = popup.locator(".qzk-win-body input").first();
  await field.fill("7");
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/peaks-out-1440.png` });

  // The theme follows, including a change made while it is out.
  const before = await popup.evaluate(() => document.documentElement.getAttribute("data-theme"));
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { theme: string; setTheme: (t: string) => void } } } }).__qz.useApp.getState();
    s.setTheme(s.theme === "dark" ? "light" : "dark");
  });
  await expect.poll(() => popup.evaluate(() => document.documentElement.getAttribute("data-theme"))).not.toBe(before);
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/peaks-out-other-theme.png` });

  // A tooltip and a menu open in the popup, not in the main window.
  await popup.locator(".qzk-win-popout").hover();
  await expect(popup.locator(".qz-tip")).toBeVisible();
  await expect(page.locator(".qz-tip")).toHaveCount(0);
  await popup.locator(".qzk-win-title").click({ button: "right" });
  await expect(popup.locator(".qzk-ctx")).toBeVisible();
  await expect(page.locator(".qzk-ctx")).toHaveCount(0);
  await popup.keyboard.press("Escape");
  await expect(popup.locator(".qzk-ctx")).toHaveCount(0);
  await expect(popup.locator(".qzk-win-popped")).toBeVisible(); // Escape did not close the window

  // A dialog in the popup, then the window closed with it open: the main window must work.
  await popup.locator(".qzk-win-body").first().click({ position: { x: 4, y: 4 } });
  await popup.keyboard.press("?");
  await expect(popup.getByRole("dialog", { name: /shortcut/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelectorAll("[inert]").length)).toBeGreaterThan(0);
  await popup.close();
  await expect(page.locator('[data-wl-window="tool:peaks"], [data-tool-window="peaks"]').first()).toBeVisible(); // back where it was
  await expect.poll(() => page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator(".qzk-wl-title-text").first().click(); // a neutral spot (not a text field)
  await page.keyboard.press("?"); // the main window's shortcuts still answer
  await expect(page.getByRole("dialog", { name: /shortcut/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.locator('[data-wl-window="tool:peaks"] input, [data-tool-window="peaks"] input').first().inputValue()).toBe("7"); // nothing typed was lost

  // Out again and back by the button.
  const [again] = await Promise.all([context.waitForEvent("page"), page.locator('[data-wl-window="tool:peaks"], [data-tool-window="peaks"]').first().getByRole("button", { name: /to its own window/ }).click()]);
  watch(again, "again");
  await again.waitForSelector(".qzk-win-popped");
  await clickToClose(again, again.getByRole("button", { name: /back/ }));
  await expect(page.locator('[data-wl-window="tool:peaks"], [data-tool-window="peaks"]').first()).toBeVisible();
  await expect.poll(() => again.isClosed()).toBe(true);
  expect(errors).toEqual([]);
});

for (const tool of [
  { name: "Curve fit", command: "Curve fit…", sel: '[data-wl-window="tool:curvefit"]' },
  { name: "Reflectometry view", command: "Reflectometry view…", sel: '[data-wl-window="tool:reflview"]' },
]) {
  test(`${tool.name} goes out and comes back`, async ({ page, context }) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await ready(page);
    await runPaletteCommand(page, tool.command);
    const win = page.locator(tool.sel).first();
    await expect(win).toBeVisible();
    const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
    await popup.waitForSelector(".qzk-win-popped");
    await popup.setViewportSize({ width: 900, height: 720 });
    if (SHOTS) await popup.screenshot({ path: `${SHOTS}/${tool.name.replace(/ /g, "-").toLowerCase()}-out.png` });
    await clickToClose(popup, popup.getByRole("button", { name: /back/ }));
    await expect(page.locator(tool.sel).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("Style goes out from its window; the layout keeps its place (saved, autosaved, undone) and it docks there again", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  const placement = () => page.evaluate(() => JSON.stringify((window as unknown as { __qz: { useApp: { getState: () => { windowLayout: { placements: Record<string, unknown> } } } } }).__qz.useApp.getState().windowLayout.placements.style));
  const saved = () => page.evaluate(async () => {
    const m = (window as unknown as { __qz: { useApp: { getState: () => Record<string, unknown> } } }).__qz.useApp.getState();
    return JSON.stringify((m.windowLayout as { placements: Record<string, unknown> }).placements.style);
  });
  const style = page.locator('[data-wl-window="style"]');
  await expect(style).toBeVisible();
  const before = JSON.parse(await placement());
  expect(before.slot, "Style starts docked").not.toBeNull();
  const [popup] = await Promise.all([context.waitForEvent("page"), style.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  expect(await popup.title()).toBe("Format");
  // out: the dock draws nothing, and the layout (what a save, the autosave and Undo read) still has Style docked where it was
  await expect(page.locator('[data-wl-window="style"]')).toHaveCount(0);
  expect(JSON.parse(await placement()), "the layout is untouched while Style is out").toEqual(before);
  expect(JSON.parse(await saved())).toEqual(before);
  // the X out there closes Style and its window, and the tooltip says so
  expect(await popup.locator(".qzk-win-close").getAttribute("title")).toBe("Close Format and this window.");
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/style-out.png` });
  await clickToClose(popup, popup.getByRole("button", { name: /back/ }));
  await expect(page.locator('[data-wl-window="style"]')).toBeVisible();
  const after = JSON.parse(await placement());
  expect(after).toEqual(before);
  expect(after.slot).toBe(before.slot);
  // the X: Style is closed and the window goes with it
  const [again] = await Promise.all([context.waitForEvent("page"), page.locator('[data-wl-window="style"]').getByRole("button", { name: /to its own window/ }).click()]);
  await again.waitForSelector(".qzk-win-popped");
  await clickToClose(again, again.locator(".qzk-win-close"));
  await expect.poll(() => again.isClosed()).toBe(true);
  expect(JSON.parse(await placement()).open).toBe(false);
  expect(errors).toEqual([]);
});

// Pictures for a human look (set QZ_SHOTS_DIR): each tool in a small and a large window of its own, light and dark.
test("tools in a window of their own, small and large, light and dark", async ({ page, context }) => {
  test.skip(!SHOTS, "pictures only when QZ_SHOTS_DIR is set");
  test.setTimeout(120_000);
  const setTheme = (t: string) => page.evaluate((v) => (window as unknown as { __qz: { useApp: { getState: () => { setTheme: (x: string) => void } } } }).__qz.useApp.getState().setTheme(v), t);
  const cases = [
    { name: "peaks", command: "Find peaks…", sel: '[data-wl-window="tool:peaks"]' },
    { name: "curvefit", command: "Curve fit…", sel: '[data-wl-window="tool:curvefit"]' },
    { name: "reflview", command: "Reflectometry view…", sel: '[data-wl-window="tool:reflview"]' },
    { name: "style", command: null, sel: '[data-wl-window="style"]' },
  ];
  for (const c of cases) {
    await ready(page); // a fresh page per tool: only the one under test is open
    if (c.command) await runPaletteCommand(page, c.command);
    const win = page.locator(c.sel).first();
    await expect(win).toBeVisible();
    const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
    await popup.waitForSelector(".qzk-win-popped");
    for (const theme of ["dark", "light"]) {
      await setTheme(theme);
      for (const [w, h] of [[460, 560], [1100, 820]]) {
        await popup.setViewportSize({ width: w, height: h });
        await popup.waitForTimeout(250);
        await popup.screenshot({ path: `${SHOTS}/${c.name}-${theme}-${w}x${h}.png` });
      }
    }
    await clickToClose(popup, popup.getByRole("button", { name: /back/ }));
  }
});

test("a collapsed tool is open in its window and collapsed again where it was; a docked one docks again", async ({ page, context }) => {
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Find peaks…");
  const win = page.locator('[data-tool-window="peaks"]');
  await expect(win).toBeVisible();
  // docked in the side column: out and back, it docks again
  await expect(win).toHaveAttribute("data-docked", "");
  const [docked] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await docked.waitForSelector(".qzk-win-popped");
  await expect(page.locator('[data-tool-window="peaks"][data-docked]')).toHaveCount(0);
  await clickToClose(docked, docked.getByRole("button", { name: /back/ }));
  await expect(page.locator('[data-tool-window="peaks"]')).toHaveAttribute("data-docked", "");
  // floating and collapsed: out it is open, back it is collapsed
  await win.getByRole("button", { name: "Float Peaks" }).click();
  await win.getByRole("button", { name: "Collapse" }).click();
  await expect(win.locator(".qzk-win-body")).toHaveCount(0);
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  await expect(popup.locator(".qzk-win-body")).toBeVisible();
  await expect(popup.locator("[data-qz-veil]")).toHaveCount(0); // the styles are in
  await clickToClose(popup, popup.getByRole("button", { name: /back/ }));
  await expect(page.locator('[data-tool-window="peaks"]')).toBeVisible();
  await expect(page.locator('[data-tool-window="peaks"] .qzk-win-body')).toHaveCount(0);
});

test("picture: a collapsed classic-frame tool in its own window (window layout)", async ({ page, context }) => {
  test.skip(!SHOTS, "pictures only when QZ_SHOTS_DIR is set");
  await ready(page);
  await runPaletteCommand(page, "Named ranges…");
  const win = page.locator('[data-tool-window="named-ranges"]');
  await expect(win).toBeVisible();
  await win.getByRole("button", { name: "Collapse" }).click();
  await expect(win.locator(".qzk-win-body")).toHaveCount(0);
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  await expect(popup.locator(".qzk-win-body")).toBeVisible();
  await expect(popup.locator("[data-qz-veil]")).toHaveCount(0);
  await popup.screenshot({ path: `${SHOTS}/collapsed-then-out.png` });
  await clickToClose(popup, popup.getByRole("button", { name: /back/ }));
  await expect(win.locator(".qzk-win-body")).toHaveCount(0); // collapsed again
});

// The popup is styled from the rules the main page holds, not from the network: every css request is refused once the main
// page has its own, and the popup must still look like the page (computed styles, the font family and the theme variables).
for (const classic of [false, true]) {
  test(`the popup is styled with every css request blocked (${classic ? "classic" : "window"} layout)`, async ({ page, context }) => {
    if (classic) await classicLayout(page);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Find peaks…");
    const win = page.locator('[data-tool-window="peaks"], [data-wl-window="tool:peaks"]').first();
    await expect(win).toBeVisible();
    if (classic) await win.getByRole("button", { name: "Float Peaks" }).click();
    await context.route("**/*.css", (route) => route.abort());
    const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
    await popup.waitForSelector(".qzk-win-popped");
    const look = (p: Page) =>
      p.evaluate(() => {
        const css = (el: Element | null, k: string) => (el ? getComputedStyle(el).getPropertyValue(k) : "");
        return {
          font: css(document.body, "font-family"),
          bg: css(document.documentElement, "--bg"),
          text: css(document.documentElement, "--text"),
          titleDisplay: css(document.querySelector(".qzk-win-title"), "display"),
          titleBorder: css(document.querySelector(".qzk-win-title"), "border-bottom-width"),
          frameBg: css(document.querySelector(".qzk-win"), "background-color"),
          sheets: document.adoptedStyleSheets.length,
          fonts: document.fonts.size,
        };
      });
    const outside = await look(page);
    const inside = await look(popup);
    expect(inside.font).toBe(outside.font);
    expect(inside.bg).toBe(outside.bg);
    expect(inside.text).toBe(outside.text);
    expect(inside.titleDisplay).toBe("flex");
    expect(inside.titleBorder).toBe("1px");
    expect(inside.frameBg).not.toBe("rgba(0, 0, 0, 0)");
    expect(inside.sheets, "the rules were adopted, not fetched").toBeGreaterThan(0);
    expect(inside.fonts, "the fonts came with them").toBeGreaterThan(0);
    await expect(popup.locator("[data-qz-veil]")).toHaveCount(0);
    // the theme still follows while it is out
    const before = await popup.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg"));
    await page.evaluate(() => {
      const s = (window as unknown as { __qz: { useApp: { getState: () => { theme: string; setTheme: (t: string) => void } } } }).__qz.useApp.getState();
      s.setTheme(s.theme === "dark" ? "light" : "dark");
    });
    await expect.poll(() => popup.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg"))).not.toBe(before);
  });
}
