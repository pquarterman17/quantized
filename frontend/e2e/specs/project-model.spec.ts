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

test("unsaved work: Ctrl+O with a data file asks nothing and adds it to the same project", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("mh-vsm-300K.txt"));
  await waitForDatasetCount(page, 1);
  const project = () =>
    page.evaluate(() => {
      const s = (window as unknown as { __qz: { useApp: { getState: () => { docEpoch: number; currentProject: unknown; browserFileName: string | null; projectDirty: boolean } } } }).__qz.useApp.getState();
      return [s.docEpoch, s.currentProject, s.browserFileName, s.projectDirty];
    });
  const dot = page.locator(".qzk-project-dirty");
  await expect(dot).toBeVisible();
  const before = await project();

  await chooseFiles(page, () => page.keyboard.press("Control+o"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 2);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(dot).toBeVisible();
  expect(await project()).toEqual(before);
});

test("a project reopened from the autosave says so, and closing it asks first", async ({ page }) => {
  // Preferences > General > On startup = Reopen last project, kept away from the server's shared prefs file.
  await page.route("**/api/prefs", (route) => route.abort());
  await page.addInitScript(() => {
    try {
      const p = JSON.parse(localStorage.getItem("qz.workflowPrefs") ?? "{}") as Record<string, unknown>;
      localStorage.setItem("qz.workflowPrefs", JSON.stringify({ ...p, onStartup: "reopen" }));
    } catch {
      /* storage blocked: the welcome screen, and the test fails on the missing notice */
    }
  });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("mh-vsm-300K.txt"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-statusbar").getByText(/^autosaved/)).toBeVisible();

  await gotoApp(page);
  await waitForDatasetCount(page, 1);
  const notice = page.getByRole("status").filter({ hasText: "Restored 1 dataset from the autosave" });
  await expect(notice).toContainText("This is the recovery copy, not a project file.");
  await expect(page.locator(".qzk-statusbar").getByText("saved", { exact: true })).toHaveCount(0);

  // Close project from the notice: the work is in no file, so it asks; Escape keeps it and the notice.
  await notice.getByRole("button", { name: "Close project" }).click();
  const question = page.getByRole("alertdialog", { name: "Save changes to this project?" });
  await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await waitForDatasetCount(page, 1);
  await expect(notice).toBeVisible();

  await notice.getByRole("button", { name: "Dismiss restore notice" }).click();
  await expect(notice).toHaveCount(0);
  await waitForDatasetCount(page, 1);
});
