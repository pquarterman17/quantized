import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

test("dense recovered Origin graphs stay inside the Library and reveal one action strip @core", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => {
    const useApp = (window as unknown as {
      __qz: { useApp: { setState: (state: object) => void } };
    }).__qz.useApp;
    useApp.setState({
      workbooks: [
        { id: "w1", name: "PNR project", originBook: "PNR" },
        { id: "w2", name: "Unrelated Origin book", originBook: "Other" },
      ],
      datasets: [
        {
          id: "d1",
          workbookId: "w1",
          name: "PNR:sheet",
          data: {
            time: [0, 1], values: [[1], [2]], labels: ["Reflectivity"], units: [""],
            metadata: { origin_book: "PNR" },
          },
        },
        {
          id: "d2",
          workbookId: "w2",
          name: "Other:sheet",
          data: {
            time: [0, 1], values: [[1], [2]], labels: ["Signal"], units: [""],
            metadata: { origin_book: "Other" },
          },
        },
      ],
      originFigures: [...Array.from({ length: 24 }, (_, index) => ({
        id: `g${index}`,
        stem: `PNR very long recovered graph ${index}`,
        datasetId: "d1",
        siblingIds: ["d1"],
        figure: {
          name: `Graph ${index} — reflectometry comparison with a deliberately long title`,
          x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: true,
          n_curves: 4, annotations: [],
        },
      })), {
        id: "unresolved", stem: "Missing source graph with a readable title",
        datasetId: null, siblingIds: ["d1"],
        figure: {
          name: "Unresolved reflectometry comparison", source_hint: "MissingBook",
          x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: true,
          n_curves: 1, annotations: [], curves: [{ book: "MissingBook", x: "A", y: "B" }],
        },
      }],
      expandedWorkbookIds: ["w1"],
      librarySelection: null,
      selectedIds: [],
    });
  });

  const library = page.locator(".qzk-library");
  const rows = page.locator(".qzk-fig-row-tree");
  await expect(rows).toHaveCount(25);
  expect(await library.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);

  // The strip is hidden until revealed, then overlays the row's right end and moves NOTHING: the name, chip and meta
  // keep their boxes (an in-flow strip squeezed the name and put buttons under the pointer, so a quick double-click
  // opened a source workbook instead of the page). It takes no pointer events for the first 300 ms.
  const actions = page.locator(".qzk-origin-figure-actions");
  await expect(actions.first()).toBeHidden();
  const nameBefore = await rows.first().locator(".qzk-fig-name").boundingBox();
  await rows.first().hover();
  await expect(actions.first()).toBeVisible();
  await expect(actions.nth(1)).toBeHidden();
  const [nameAfter, stripBox, rowBox] = await Promise.all([rows.first().locator(".qzk-fig-name").boundingBox(), actions.first().boundingBox(), rows.first().boundingBox()]);
  expect(nameAfter).toEqual(nameBefore);
  expect(stripBox!.x + stripBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 1);

  // The whole row (name + action strip) is the graph's treeitem.
  await rows.first().focus();
  await expect(actions.first()).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(actions.first().getByTitle("Open in a new graph window")).toBeFocused();

  const unresolved = rows.last();
  const unresolvedItem = unresolved.locator(".qzk-fig-item");
  const unresolvedActions = unresolved.locator(".qzk-origin-figure-actions");
  await expect(unresolvedActions).toHaveCSS("position", "static");
  // Recover… is the unresolved row's one action: visible AND enabled (the row
  // is described as unresolved, never aria-disabled, which would disable it).
  const recover = unresolvedActions.getByRole("button", { name: /Recover unresolved Origin bindings/ });
  await expect(recover).toBeVisible();
  await expect(recover).toBeEnabled();
  await expect(unresolved).not.toHaveAttribute("aria-disabled", "true");
  const [itemBox, actionBox] = await Promise.all([unresolvedItem.boundingBox(), unresolvedActions.boundingBox()]);
  expect(itemBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(itemBox!.width).toBeGreaterThan(20);
  expect(itemBox!.x + itemBox!.width).toBeLessThanOrEqual(actionBox!.x + 1);

  // Project Explorer: the high-density branch can be isolated directly from
  // its right-click menu, remains width-safe at every @core scale, and can be
  // collapsed/expanded as one operation without changing the project model.
  await page.locator('[data-lib-row="workbook:w1"]').click({ button: "right" });
  await page.getByText("Focus on this workbook", { exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Focused Library location" })).toContainText("PNR project");
  await expect(page.getByText("Unrelated Origin book", { exact: true })).toHaveCount(0);
  expect(await library.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);

  await page.getByRole("button", { name: "Collapse all folders and workbooks in view" }).click();
  await expect(rows).toHaveCount(0);
  await page.getByRole("button", { name: "Expand all folders and workbooks in view" }).click();
  await expect(rows).toHaveCount(25);
});
