// A project comes back as it was saved, through the real app: the saved .dwk opened in a fresh
// browser, the crash-recovery copy after a reload (also a reload inside the autosave debounce), and
// a held session that further work must not delete.

import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, restoreLastSession, waitForDatasetCount } from "../utils/harness";

type Store = { getState: () => Record<string, (...a: unknown[]) => unknown> & { datasets: { id: string }[]; activeId: string } };
type Doc = Record<string, unknown>;

/** Import one fixture and set things a user would call their work. */
async function makeWork(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("mh-vsm-300K.txt"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    const id = s.activeId;
    s.setDatasetNotes(id, 'cooled in 1 T, "field" / 𝛼 🧲');
    s.addDatasetTag(id, "bulk/a");
    s.addFormula(id, "doubled", "x*2");
    s.setRowsExcluded(id, [1, 2]);
    s.renameDataset(id, `sample "A" / 🧲 ${"long ".repeat(40)}`);
    s.setXLim([-1000, 1000]);
    s.setYScale("log");
  });
}

/** The document, without what a new save always changes. */
function comparable(text: string): Doc {
  const doc = JSON.parse(text) as Doc;
  delete doc.savedAt;
  return doc;
}

async function save(page: Page): Promise<string> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  return (await download.path())!;
}

/** The autosave's newest text, or the on-hide stash. */
const autosaveHolds = (page: Page, needle: string): Promise<boolean> =>
  page.evaluate(
    (n) => new Promise<boolean>((resolve) => {
      const req = indexedDB.open("qz.autosave", 1);
      req.onerror = () => resolve(false);
      req.onsuccess = () => {
        const get = req.result.transaction("generations", "readonly").objectStore("generations").getAll();
        get.onsuccess = () => {
          req.result.close();
          resolve((get.result as { text: string }[]).some((g) => g.text.includes(n)));
        };
        get.onerror = () => resolve(false);
      };
    }),
    needle,
  );

test("a saved project reopens in a fresh browser as the same document", async ({ page, browser }) => {
  await makeWork(page);
  const first = await save(page);

  const fresh = await (await browser.newContext()).newPage();
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), first);
  await waitForDatasetCount(fresh, 1);
  const second = await save(fresh);
  expect(comparable(readFileSync(second, "utf8"))).toEqual(comparable(readFileSync(first, "utf8")));
  await fresh.context().close();
});

test("a reload right after an edit offers the newest state back", async ({ page }) => {
  await makeWork(page);
  const before = comparable(readFileSync(await save(page), "utf8"));
  // Edit and reload at once: inside the autosave debounce, so the on-hide stash carries it.
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    s.addDatasetTag(s.activeId, "last-second");
  });
  await page.reload();
  await restoreLastSession(page);
  await waitForDatasetCount(page, 1);
  const after = comparable(readFileSync(await save(page), "utf8"));
  const datasets = before.datasets as { tags: string[] }[];
  datasets[0]!.tags.push("last-second");
  expect(after.datasets).toEqual(before.datasets);
});

test("ignoring the offer and working on deletes nothing", async ({ page }) => {
  await makeWork(page);
  await expect.poll(() => autosaveHolds(page, "cooled in 1 T"), { timeout: 15_000 }).toBe(true);
  for (const round of ["one", "two", "three", "four"]) {
    await page.reload();
    await expect(page.getByRole("button", { name: /Restore last session/ })).toBeVisible();
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
    await waitForDatasetCount(page, 1);
    await page.evaluate((tag) => {
      const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
      s.addDatasetTag(s.activeId, tag);
    }, `round-${round}`);
    await expect.poll(() => autosaveHolds(page, `round-${round}`), { timeout: 15_000 }).toBe(true);
  }
  expect(await autosaveHolds(page, "cooled in 1 T")).toBe(true);
});
