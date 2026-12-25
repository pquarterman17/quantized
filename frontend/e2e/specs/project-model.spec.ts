// The project model through the real app: import, save (naming it once), edit,
// close (asked), and open again.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Store = { getState: () => Record<string, (...a: unknown[]) => unknown> & { activeId: string } };

const file = async (page: Page, name: string) => {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  return page.getByRole("menuitem", { name, exact: true });
};
const edit = (page: Page, tag: string) =>
  page.evaluate((t) => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    s.addDatasetTag(s.activeId, t);
  }, tag);

test("save, close with the question, and reopen a project @core", async ({ page }, testInfo) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("mh-vsm-300K.txt"));
  await waitForDatasetCount(page, 1);
  const dot = page.locator(".qzk-project-dirty");
  await expect(dot).toBeVisible();

  // First Save: the project is named, then downloaded.
  await (await file(page, "Save")).click();
  const naming = page.getByRole("dialog", { name: "Save project" });
  await naming.getByRole("textbox").fill("hysteresis");
  const [download] = await Promise.all([page.waitForEvent("download"), naming.getByRole("button", { name: "Save" }).click()]);
  expect(download.suggestedFilename()).toBe("hysteresis.dwk");
  const saved = testInfo.outputPath("hysteresis.dwk"); // a browser open takes its name from the file
  await download.saveAs(saved);
  await expect(page.locator(".qzk-project")).toHaveText("hysteresis.dwk");
  await expect(dot).toHaveCount(0);
  await expect(page.locator(".qzk-statusbar").getByText("saved", { exact: true })).toBeVisible();

  // An edit, then Close project: asked, and Cancel keeps everything.
  await edit(page, "edited");
  await expect(dot).toBeVisible();
  await (await file(page, "Close project")).click();
  const question = page.getByRole("alertdialog", { name: /Save changes to hysteresis\.dwk/ });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await waitForDatasetCount(page, 1);

  await (await file(page, "Close project")).click();
  await question.getByRole("button", { name: "Don't save" }).click();
  await waitForDatasetCount(page, 0);
  await expect(page.locator(".qzk-project")).toHaveCount(0);

  // Open…: nothing to lose, so straight to the picker.
  const open = await file(page, "Open…");
  await chooseFiles(page, () => open.click(), saved);
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-project")).toHaveText("hysteresis.dwk");
  await expect(dot).toHaveCount(0);
});
