// Redesign 6.6: the chords work in a real browser engine (the page receives the
// key and the app's command runs), the shortcut sheet is searchable, and a
// tool's "?" opens a popover beside it. In XBROWSER_SPECS, so CI also runs it
// on Firefox and WebKit. What no test can see: chords a browser takes for
// itself before the page gets them (Ctrl+N), which is why that one is printed
// in the desktop app only.

import { expect, test, type Page } from "@playwright/test";

import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const searchOpen = (page: Page) =>
  page.evaluate(() => (window as unknown as { __qz: { useApp: { getState(): { searchOpen: boolean } } } }).__qz.useApp.getState().searchOpen);

/** Press `chord`, wait for the dialog `name`, then close it with Escape. */
async function opens(page: Page, chord: string, name: RegExp): Promise<void> {
  await page.keyboard.press(chord);
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  // Wait on state: a dialog takes focus in the same step that makes Escape its own. WebKit can paint it a
  // moment earlier, and an Escape sent then reaches the page behind it (measured: 5 of 10 runs).
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[role=dialog]") !== null)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name })).toBeHidden();
}

test("the new chords run their commands, and never while typing @core", async ({ page }) => {
  await gotoApp(page);

  await chooseFiles(page, () => page.keyboard.press("Control+i"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  // Ctrl+O is Open…, and takes a data file too. The first import is in no file yet, so it asks first.
  await chooseFiles(
    page,
    async () => {
      await page.keyboard.press("Control+o");
      await page.getByRole("alertdialog").getByRole("button", { name: "Don't save" }).click();
    },
    fixturePath("linear-ramp.csv"),
  );
  await waitForDatasetCount(page, 2);

  await page.keyboard.press("Control+d");
  await waitForDatasetCount(page, 3);
  await page.keyboard.press("Control+z");
  await waitForDatasetCount(page, 2);

  await page.locator("body").focus();
  await page.keyboard.press("Control+a");
  await expect(page.locator('[data-ds-id][aria-selected="true"]')).toHaveCount(2);

  await opens(page, "F1", /^Help$/);
  await opens(page, "Control+e", /Export/);
  await opens(page, "Control+Shift+E", /Export/);

  await page.keyboard.press("Control+Shift+C");
  await expect(page.getByRole("menu", { name: "Copy as" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Copy as" })).toBeHidden();

  await page.keyboard.press("Control+f");
  await expect(page.getByPlaceholder("dataset, column, tag, note, report…")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => searchOpen(page)).toBe(false);

  // Typing: in the command palette's box, Ctrl+D is the box's own key.
  await page.keyboard.press("Control+k");
  await expect(page.getByPlaceholder("Type a command…")).toBeFocused();
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Control+Shift+F");
  await page.keyboard.press("Escape");
  await waitForDatasetCount(page, 2);
  expect(await searchOpen(page)).toBe(false);
});

test("the shortcut sheet searches, and a tool's ? opens beside it @core", async ({ page }) => {
  await gotoApp(page);
  await chooseFiles(page, () => page.keyboard.press("Control+i"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);

  await page.locator("body").focus();
  await page.keyboard.press("Shift+?");
  const sheet = page.getByRole("dialog", { name: "Keyboard & mouse shortcuts" });
  const search = sheet.getByRole("searchbox", { name: "Search shortcuts" });
  await expect(search).toBeFocused();
  await search.fill("copy as");
  await expect(sheet.locator(".qzk-sc-row")).toHaveCount(1);
  await expect(sheet.locator("kbd")).toHaveText("Ctrl Shift C");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.locator("body").focus();
  await page.keyboard.press("f"); // the curve-fit tool
  const help = page.getByRole("button", { name: "Help for Curve fit" });
  await help.click();
  const pop = page.getByRole("dialog", { name: /^Help: / });
  await expect(pop).toBeVisible();
  const [a, b] = [(await help.boundingBox())!, (await pop.boundingBox())!];
  expect(Math.abs(b.y - (a.y + a.height)) < 16 || Math.abs(b.y + b.height - a.y) < 16).toBe(true);
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  await expect(help).toBeFocused();

  // Full help, then Escape: focus is back on the "?" (not lost with the popover's button).
  await help.click();
  await pop.getByRole("button", { name: "Full help" }).click();
  await expect(page.getByRole("dialog", { name: /^Help$/ })).toBeVisible();
  await expect(pop).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[role=dialog]")?.querySelector("h2")?.textContent)).toBe("Help"); // as in opens()
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /^Help$/ })).toBeHidden();
  await expect(help).toBeFocused();
});
