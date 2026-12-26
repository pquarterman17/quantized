// BUG-053 in a real browser: while the desktop window is leaving, it is covered
// and nothing done to it lands. The leave is held where it stops the jobs, and
// the shell then ignores the close (its native "Keep open", which it does not
// tell the page about). The fake shell is utils/fakeShell.ts.

import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { dropFileOnto } from "../utils/dnd";
import { startFakeShell, type FakeShell } from "../utils/fakeShell";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

let dir = "";
let shell: FakeShell;

test.beforeAll(async () => {
  test.setTimeout(120_000); // a cold server import
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "qz-closing-")));
  shell = await startFakeShell(path.join(dir, "config"));
});

test.afterAll(async () => {
  await shell?.stop();
  rmSync(dir, { recursive: true, force: true });
});

const snapshot = (page: Page) =>
  page.evaluate(() => {
    type State = { datasets: unknown[]; selectedIds: string[]; activeId: string | null; dirtyRevision: number; plotTool: string };
    const s = (window as unknown as { __qz: { useApp: { getState: () => State } } }).__qz.useApp.getState();
    return { datasets: s.datasets.length, selectedIds: s.selectedIds.join(), activeId: s.activeId, dirtyRevision: s.dirtyRevision, plotTool: s.plotTool };
  });

test("Closing… covers the window while it leaves, and goes when the shell keeps it open", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoApp(page, shell.origin);
  await expect.poll(() => shell.notices.at(-1)).toEqual({ op: "close_guard", armed: true });
  const library = page.locator(".qzk-library");
  await dropFileOnto(page, library, fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  await dropFileOnto(page, library, fixturePath("two-peaks.csv"));
  await waitForDatasetCount(page, 2);
  // In the tree a click on a row selects it (double-click opens it).
  const selected = async () => (await snapshot(page)).selectedIds;
  const rowOf = (name: string) => library.locator("[data-ds-id]").filter({ hasText: name }).locator(".qzk-ds-name");
  const row = rowOf("linear-ramp");
  await rowOf("two-peaks").click();
  const other = await selected();
  await row.click();
  await expect.poll(selected).not.toBe(other); // the click used below does select a row
  const wanted = await selected();
  const at = (await row.boundingBox())!;
  const clickRow = () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await rowOf("two-peaks").click();
  await expect.poll(selected).toBe(other);
  const before = await snapshot(page);

  // Dirty and unnamed, so it asks. The leave is held at its job list.
  const question = page.getByRole("alertdialog", { name: "Save changes to this project?" });
  const seq = await shell.requestClose(page);
  await expect(question).toBeVisible();
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/jobs", async (route) => {
    await held;
    await route.continue();
  });
  await question.getByRole("button", { name: "Don't save" }).click();

  const closing = page.getByRole("status", { name: "Closing…" });
  await expect(closing).toBeVisible();
  await expect(closing).toBeFocused();
  await expect(closing).toContainText("Stopping jobs…");
  await clickRow();
  for (const key of ["z", "Delete", "Control+z", "Alt+f", "F10", "Tab"]) await page.keyboard.press(key);
  await dropFileOnto(page, library, fixturePath("dataset-a.csv"));
  await expect(closing).toBeFocused();
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(await library.evaluate((el) => el.closest("[inert]") !== null)).toBe(true);
  expect(await snapshot(page)).toEqual(before);

  shell.keepOpen(); // so the close the page is about to send is ignored
  release();
  await expect.poll(() => shell.decisions).toEqual([{ close: true, seq, honoured: false }]);
  await expect(closing).toHaveCount(0);
  await expect(page.locator("[inert]")).toHaveCount(0);
  await clickRow();
  await expect.poll(selected).toBe(wanted);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // off the Library
  await page.keyboard.press("z");
  await expect.poll(async () => (await snapshot(page)).plotTool).toBe("zoom");
});
