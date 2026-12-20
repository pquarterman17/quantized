// A graph row four folders deep: the redundant "Graph" chip gives way so the graph's own name keeps the row
// (it was left ~43 px beside the chip and the "XRD · ≈" meta at the default 210 px Library).
import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

test("a graph row at depth 4 keeps a readable name at 1360 px", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoApp(page);
  await page.evaluate(() => {
    const useApp = (window as unknown as { __qz: { useApp: { setState: (state: object) => void } } }).__qz.useApp;
    useApp.setState({
      folders: [1, 2, 3, 4].map((n) => ({ id: `f${n}`, name: `Level${n}`, parentId: n === 1 ? null : `f${n - 1}`, order: 0 })),
      expandedFolders: ["f1", "f2", "f3", "f4"],
      workbooks: [{ id: "w1", name: "Book1", originBook: "Book1", folderId: "f4" }],
      datasets: [{ id: "d1", workbookId: "w1", name: "proj:Book1", data: { time: [0, 1], values: [[1], [2]], labels: ["Signal"], units: [""], metadata: { origin_book: "Book1" } } }],
      originFigures: [{
        id: "g1", stem: "XRD", datasetId: "d1", siblingIds: ["d1"],
        figure: { name: "Graph12", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [] },
      }],
      expandedWorkbookIds: ["w1"],
      librarySelection: null,
      selectedIds: [],
    });
  });
  const row = page.locator(".qzk-fig-row").first();
  await expect(row).toBeVisible();
  const name = row.locator(".qzk-fig-name");
  const m = await name.evaluate((e) => ({ w: e.clientWidth, whole: e.scrollWidth <= e.clientWidth + 1 }));
  await page.screenshot({ path: test.info().outputPath("pass2-library-graph-depth4.png"), clip: { x: 0, y: 60, width: 330, height: 400 } });
  expect(m.whole, `the graph name is whole (${m.w} px)`).toBe(true);
  expect(m.w, "the name has room to read").toBeGreaterThanOrEqual(50);
});
