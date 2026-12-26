// UX-022: after a menu closes, keyboard focus is somewhere deliberate (never the
// page body), and Delete removes a dataset only from the Library.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const datasets = (page: Page) =>
  page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { datasets: unknown[] } } } }).__qz.useApp.getState().datasets.length);

/** Where focus is, as a short description the failure message can show. */
const focusAt = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "body";
    if (a.closest(".qzk-library")) return "library";
    if (a.closest("[data-work-surface]")) return "surface";
    return `${a.tagName} ${a.getAttribute("class") ?? ""}`;
  });

const item = (page: Page, name: RegExp) => page.locator('.qzk-menu-pop [role^="menuitem"]').filter({ hasText: name }).first();

/** Open a menu by its Alt letter and run a command, keyboard only. */
async function runMenu(page: Page, letter: string, path: RegExp[]): Promise<void> {
  await page.keyboard.press(`Alt+${letter}`);
  await expect(page.locator(".qzk-menu-pop").first()).toBeVisible();
  for (const [i, name] of path.entries()) {
    const row = item(page, name);
    await row.focus();
    await page.keyboard.press(i < path.length - 1 ? "ArrowRight" : "Enter");
  }
  await expect(page.locator(".qzk-menu-pop")).toHaveCount(0);
}

async function deleteRemovesNothing(page: Page, after: string): Promise<void> {
  const before = await datasets(page);
  // Clear the line, so the answer below is this press's own.
  await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { setStatus: (s: string) => void } } } }).__qz.useApp.getState().setStatus(""));
  await page.keyboard.press("Delete");
  await page.keyboard.press("Backspace");
  // The handler answers in the status line once its chunk is in: wait for that, then count.
  await expect(page.getByText(/nothing was removed/).first(), after).toBeVisible();
  expect(await datasets(page), after).toBe(before);
}

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".uplot").first()).toBeVisible();
}

test.describe("menu focus and Delete @core", () => {
  test("ten menu-bar commands leave focus on the graph, where Delete removes nothing", async ({ page }) => {
    await load(page);
    await page.locator(".u-over").first().click({ position: { x: 40, y: 40 } });
    await expect.poll(() => focusAt(page)).toBe("surface");

    const commands: [string, RegExp[]][] = [
      ["p", [/grid lines/i]],
      ["p", [/legend$/i]],
      ["p", [/smart autoscale/i]],
      ["p", [/axes$|^axes/i, /log$/i]],
      ["p", [/axes$|^axes/i, /linear$/i]],
      ["p", [/autoscale/i]],
      ["e", [/undo/i]],
      ["e", [/redo/i]],
      ["e", [/duplicate dataset/i]],
      ["p", [/grid lines/i]],
    ];
    for (const [letter, path] of commands) {
      const what = `${letter}: ${path.map((p) => p.source).join(" > ")}`;
      await runMenu(page, letter, path);
      if (/duplicate/.test(what)) await waitForDatasetCount(page, 2); // it lands after a lazy load
      await expect.poll(() => focusAt(page), what).toBe("surface");
      await deleteRemovesNothing(page, what);
    }
  });

  test("Escape, the title bar's Search box and Ctrl+K return to the Library row", async ({ page }) => {
    await load(page);
    const row = page.locator("[data-ds-id]").first();
    await row.focus();

    await page.keyboard.press("Alt+p");
    await expect(page.locator(".qzk-menu-pop")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    await page.keyboard.press("F10");
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    for (const open of [() => page.keyboard.press("Control+k"), () => page.locator(".qzk-search").click()]) {
      await open();
      const input = page.getByRole("combobox", { name: "Command" });
      await expect(input).toBeFocused();
      await input.fill("grid lines");
      await page.keyboard.press("Enter");
      await expect(input).toHaveCount(0);
      await expect(row).toBeFocused();
    }

    // From the Library, Delete still removes (to the Trash).
    await page.keyboard.press("Delete");
    await waitForDatasetCount(page, 0);
    await expect.poll(() => focusAt(page)).not.toBe("body");
  });

  // The Delete key's targets, from the running app: a note the graph shows selected, never the dataset behind it.
  test("a note typed on the graph is removed by Delete; the dataset stays", async ({ page }) => {
    await load(page);
    const notes = () => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { annotations: unknown[] } } } }).__qz.useApp.getState().annotations.length);
    await page.locator(".u-over").first().click({ button: "right", position: { x: 200, y: 200 } });
    await item(page, /add text here/i).click();
    const box = page.getByTestId("inplace-text-input");
    await expect(box).toBeFocused();
    await page.keyboard.type("hello");
    await page.keyboard.press("Enter");
    await expect(box).toHaveCount(0);
    await expect.poll(notes).toBe(1);
    // The box is gone: the keyboard is back on the graph, which shows the new note selected.
    await expect.poll(() => focusAt(page)).toBe("surface");

    // A menu command in between changes nothing about that.
    await runMenu(page, "p", [/grid lines/i]);
    await expect.poll(() => focusAt(page)).toBe("surface");
    await page.keyboard.press("Delete");
    await expect.poll(notes).toBe(0);
    expect(await datasets(page)).toBe(1);

    // One undo step brings it back, and the keyboard has not moved.
    await page.keyboard.press("Control+z");
    await expect.poll(notes).toBe(1);
    await expect.poll(() => focusAt(page)).toBe("surface");
  });

  test("after a menu command the Library row still has its keys: arrows, Ctrl+A, F2, Escape, Ctrl+D, Ctrl+Z", async ({ page }) => {
    await load(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
    await waitForDatasetCount(page, 2);
    const rows = page.locator("[data-ds-id]");
    const selected = () => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { selectedIds: string[] } } } }).__qz.useApp.getState().selectedIds.length);
    await rows.first().click();
    await expect(rows.first()).toBeFocused();

    await runMenu(page, "p", [/grid lines/i]);
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();

    await runMenu(page, "p", [/grid lines/i]);
    await page.keyboard.press("Control+a");
    await expect.poll(selected).toBe(2);

    await runMenu(page, "p", [/grid lines/i]);
    await page.keyboard.press("F2");
    const rename = page.locator(".qzk-library input.qzk-ds-name");
    await expect(rename).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(rename).toHaveCount(0);
    await expect(rows.nth(1)).toBeFocused();
    expect(await datasets(page)).toBe(2);

    await runMenu(page, "p", [/grid lines/i]);
    await page.keyboard.press("Control+d");
    await waitForDatasetCount(page, 3);
    await page.keyboard.press("Control+z");
    await waitForDatasetCount(page, 2);
    await expect.poll(() => focusAt(page)).toBe("library");
  });

  test("a right-click menu command and a menu-bar dialog leave focus deliberately", async ({ page }) => {
    await load(page);
    await page.locator(".u-over").first().click({ button: "right", position: { x: 60, y: 60 } });
    await expect(page.locator(".qzk-menu-pop").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect.poll(() => focusAt(page)).toBe("surface");

    // A dialog keeps focus, and gives it back to the graph when closed.
    await runMenu(page, "f", [/preferences/i]);
    const dialog = page.getByRole("dialog", { name: "Preferences" });
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => focusAt(page)).toBe("surface");
  });
});
