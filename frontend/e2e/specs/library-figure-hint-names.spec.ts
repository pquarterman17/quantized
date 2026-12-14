// A collapsed folder or book that holds graph pages wears a "figures: N" hint. At the default 210 px Library the hint was
// `flex-shrink: 0` and took ~65 px, leaving a nested row's own name ten pixels ("S.", "B."): an Origin project's folders
// were unreadable. In a narrow Library the hint now shows the figure mark and the count, and the name keeps the row.

import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

test("a collapsed book's name stays whole beside its figures hint at 1360 px", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoApp(page);
  await page.evaluate(() => {
    const useApp = (window as unknown as { __qz: { useApp: { setState: (state: object) => void } } }).__qz.useApp;
    const sheet = (id: string, workbookId: string, book: string) => ({
      id, workbookId, name: `proj:${book}`,
      data: { time: [0, 1], values: [[1], [2]], labels: ["Signal"], units: [""], metadata: { origin_book: book } },
    });
    useApp.setState({
      folders: [{ id: "f1", name: "proj", parentId: null, order: 0 }, { id: "f2", name: "S5", parentId: "f1", order: 0 }],
      expandedFolders: ["f1", "f2"],
      workbooks: [{ id: "w1", name: "Book28", originBook: "Book28", folderId: "f2" }],
      datasets: [sheet("d1", "w1", "Book28")],
      originFigures: [{
        id: "g1", stem: "proj", datasetId: "d1", siblingIds: ["d1"],
        figure: { name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [] },
      }],
      expandedWorkbookIds: [], // collapsed: the hint shows
      librarySelection: null,
      selectedIds: [],
    });
  });
  const row = page.locator(".qzk-workbook-row", { hasText: "Book28" }).first();
  await expect(row.locator(".qzk-figure-hint")).toBeVisible();
  const name = row.locator(".qzk-group-name");
  expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "the book name is whole beside the hint").toBe(true);
});
