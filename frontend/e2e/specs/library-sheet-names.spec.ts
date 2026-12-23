import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

// An Origin workbook's sheets carry their own tab names. In a narrow tree row the book part of the
// name gives way first; a sheet name too long for the row ends in an ellipsis, never mid-letter.
test("sheet names stay readable in a narrow library row @core", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => {
    const useApp = (window as unknown as { __qz: { useApp: { setState: (state: object) => void } } }).__qz.useApp;
    const sheet = (n: number, name: string) => ({
      id: `d${n}`, workbookId: "w1", name: n === 1 ? "A_project:FitBook" : `A_project:FitBook@${n} — FitBook (${name})`,
      data: { time: [0, 1], values: [[1], [2]], labels: ["Signal"], units: [""], metadata: { origin_book: n === 1 ? "FitBook" : `FitBook@${n}`, origin_sheet_name: name } },
    });
    useApp.setState({
      folders: [{ id: "f1", name: "A_project", parentId: null, order: 0 }], expandedFolders: ["f1"],
      workbooks: [{ id: "w1", name: "FitBook", originBook: "FitBook", folderId: "f1" }], expandedWorkbookIds: ["w1"],
      datasets: [sheet(1, "Alpha"), sheet(2, "Beta"), sheet(3, "FitNLCurve1"), sheet(4, "FitNLCurve12")],
    });
  });
  const tails = page.locator(".qz-mid-ellipsis-tail");
  await expect(tails.filter({ hasText: "Beta" })).toBeVisible();
  const seen = await tails.evaluateAll((els) => els.map((el) => {
    const row = el.closest(".qz-mid-ellipsis")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(el);
    // No pixel of slack: a hundredth too narrow already draws the ellipsis.
    return { text: el.textContent, whole: text.getBoundingClientRect().width <= box.width + 0.005, inside: box.right <= row.right + 1, dots: getComputedStyle(el).textOverflow };
  }));
  expect(seen.length).toBeGreaterThanOrEqual(3);
  for (const s of seen) expect(s, JSON.stringify(s)).toMatchObject({ inside: true, dots: "ellipsis" });
  expect(seen.find((s) => s.text!.includes("Beta"))!.whole).toBe(true);
  await page.screenshot({ path: test.info().outputPath("rows.png") });
});
