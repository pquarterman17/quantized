// GUI redesign 6.5: the Format panel keeps ONE card order whatever is shown or selected. A plain plot, a stacked
// plot and a 2-D map list their cards in the same order (a card that does not apply is left out); selecting a curve
// opens its card where it is; Tab walks the card headers in that order.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { showView } from "../utils/viewLayers";

const panel = (page: Page) => page.locator(".qzk-inspector");
const cards = (page: Page) => panel(page).locator("details.qz-card[data-card-id]");
const cardIds = (page: Page) => cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-card-id")));
const openIds = (page: Page) => panel(page).locator("details.qz-card[data-card-id][open]").evaluateAll((els) => els.map((e) => e.getAttribute("data-card-id")));

// The documented order, for a curve dataset that has no import notes and no Origin provenance.
const PLOT = [
  "Axes", "Plot objects", "Series style", "Point labels", "Channels", "Titles & labels", "Legend",
  "Fit overlays", "Reference lines", "Region shades", "Annotations", "Shapes",
  "Notes", "Error columns", "Corrections", "Channel statistics", "Metadata", "Macro recorder",
];

async function loadCurves(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-curves.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
}

async function seedMap(page: Page): Promise<void> {
  await page.evaluate(() => {
    const time: number[] = [];
    const rows: number[][] = [];
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 9; i++) {
        time.push(i);
        rows.push([i, j, 1 + i * j]);
      }
    const useApp = (window as unknown as { __qz: { useApp: { setState: (state: object) => void } } }).__qz.useApp;
    useApp.setState({
      datasets: [{ id: "map", name: "map", data: { time, values: rows, labels: ["X", "Y", "Intensity"], units: ["", "", "counts"], metadata: { is2D: true, map_shape: [9, 9] } } }],
      activeId: "map", selectedIds: ["map"], stageTab: "map",
    });
  });
  await waitForDatasetCount(page, 1);
}

test.describe("Format panel card order @core", () => {
  test("a plain plot and a stacked plot list the same cards in the same order, Axes and Plot objects open", async ({ page }) => {
    await classicLayout(page);
    await gotoApp(page);
    await loadCurves(page);
    await expect.poll(() => cardIds(page)).toEqual(PLOT);
    expect(await openIds(page)).toEqual(["Axes", "Plot objects"]);

    await showView(page, "stack");
    await expect(page.locator(".qzk-stage .u-over")).toHaveCount(2);
    await expect.poll(() => cardIds(page)).toEqual(PLOT);
  });

  test("a map keeps the order, without the cards that style curves", async ({ page }) => {
    await classicLayout(page);
    await gotoApp(page);
    await seedMap(page);
    const curveOnly = new Set(["Series style", "Point labels", "Fit overlays"]);
    const expected = PLOT.filter((id) => !curveOnly.has(id));
    expected.splice(expected.indexOf("Axes") + 1, 0, "2-D map");
    await expect.poll(() => cardIds(page)).toEqual(expected);
  });

  test("selecting a curve opens its card without moving it, Tab follows the order, and a choice is remembered", async ({ page }) => {
    await gotoApp(page);
    await loadCurves(page);
    // The layout window says "Format"; the panel does not repeat it.
    await expect(panel(page).locator(".qzk-insp-title")).toBeHidden();
    await expect.poll(() => cardIds(page)).toEqual(PLOT);

    await panel(page).getByLabel("Select plot object").selectOption("series:1");
    await expect(cards(page).and(page.locator("[data-card-id='Series style']"))).toHaveAttribute("open", "");
    await expect(panel(page).locator("#series-style-1")).toBeInViewport();
    expect(await cardIds(page)).toEqual(PLOT);

    const axes = panel(page).locator("details[data-card-id='Axes'] > summary");
    await expect(axes).toHaveAttribute("aria-expanded", "true");
    await axes.focus();
    await page.keyboard.press("Enter");
    await expect(axes).toHaveAttribute("aria-expanded", "false");
    // Tab from the first header reaches every later header, top to bottom.
    const reached: string[] = ["Axes"];
    for (let i = 0; i < 200 && reached[reached.length - 1] !== PLOT[PLOT.length - 1]; i++) {
      await page.keyboard.press("Tab");
      const id = await page.evaluate(() => (document.activeElement?.tagName === "SUMMARY" ? document.activeElement.parentElement?.getAttribute("data-card-id") : null));
      if (id) reached.push(id);
    }
    expect(reached).toEqual(PLOT);

    await page.reload();
    await loadCurves(page);
    await expect(panel(page).locator("details[data-card-id='Axes'] > summary")).toHaveAttribute("aria-expanded", "false");
  });
});
