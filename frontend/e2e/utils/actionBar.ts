// Drive the window layout's chrome: the Action bar's Layout menu and a window's own menu (GUI redesign 4.1, 4.2).

import type { Locator, Page } from "@playwright/test";

const rowIn = (page: Page, name: string | RegExp) =>
  page.getByRole("menuitem", { name }).or(page.getByRole("menuitemcheckbox", { name })).first();

export const actionBar = (page: Page): Locator => page.getByRole("toolbar", { name: /^Actions for / });

/** Pick a row of one of the bar's menus, by the menu button's name. */
export async function pickInBar(page: Page, menu: string | RegExp, row: string | RegExp): Promise<void> {
  await actionBar(page).getByRole("button", { name: menu }).click();
  await rowIn(page, row).click();
}

/** Layout > "Tile all", "Data window", ... */
export const pickLayout = (page: Page, row: string | RegExp): Promise<void> => pickInBar(page, "Layout", row);

/** Pick a row of a window's menu; `frame` is the window (or anything holding exactly its title bar). */
export async function pickInWindow(frame: Locator, row: string | RegExp): Promise<void> {
  await frame.locator("[data-wl-menu]").first().click();
  await rowIn(frame.page(), row).click();
}

/** Move the window to a desktop window of its own (the caller waits for the page): from the window menu, or, on a
 *  classic-layout tool, by the button it has there. */
export async function popOut(frame: Locator): Promise<void> {
  if (await frame.locator("[data-wl-menu]").count()) await pickInWindow(frame, "Move to its own window");
  else await frame.getByRole("button", { name: /to its own window/ }).click();
}
