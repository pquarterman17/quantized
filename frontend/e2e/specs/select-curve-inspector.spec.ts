// UX-A: the selection-driven Inspector, in a real browser. With the Pointer
// tool, a click ON the curve (the real canvas hit target, at every DPI scale
// of the @core matrix) selects it: the Inspector names it and offers Edit…
// (item 50), which opens the curve's popup where one swatch recolours it. A
// legend row click selects that curve WITHOUT hiding it (visibility is the
// swatch toggle), and Esc clears. `linear-ramp.csv` is a monotonic diagonal.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { applyPopup } from "../utils/objectPopup";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Qz = {
  __qz: { useApp: { getState: () => { seriesStyles: Record<number, { color?: string }>; hiddenChannels: number[] } } };
};

/** Click ON the curve. The plot area's centre need not be on it (the autoscale pads Y), so hover there and click the curve
 *  point the cursor marks at that X.
 *
 *  The plot is rebuilt ONCE when the figure font arrives (`useFigureFontEpoch`, by design: the canvas text takes the real
 *  metrics). A rebuild between the hover and the click drops the cursor point (its box is null until the mouse moves again),
 *  which failed this click now and then under load. So: wait for the font (state), then do hover + read + click as one step
 *  that is retried until its outcome (the selection halo) is there; a click that fell on a plot being rebuilt selects nothing. */
async function clickOnTheCurve(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.load("12px Arimo").then(() => undefined)); // not `check`: true at once where the system has an Arimo
  const over = page.locator(".qzk-stage .u-over");
  await expect(async () => {
    await over.hover();
    const pt = await page.locator(".qzk-stage .u-cursor-pt").first().boundingBox();
    expect(pt, "cursor point geometry").not.toBeNull();
    await page.mouse.click(pt!.x + pt!.width / 2, pt!.y + pt!.height / 2);
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", /^series:/, { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

test.describe("Click a curve, edit it through Edit… @core", () => {
  test("canvas click selects the curve, Edit… opens its popup, a swatch recolours it; a legend row selects without hiding", async ({ page }) => {
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
    await waitForDatasetCount(page, 1);

    const over = page.locator(".qzk-stage .u-over");
    await expect(over).toBeVisible();
    const selection = page.getByRole("region", { name: "Selection" });
    await expect(selection.getByRole("status")).toHaveText("Nothing");

    // Click 1: ON the curve.
    await clickOnTheCurve(page);
    await expect(selection.getByRole("status")).toContainText("Curve:");
    // Item 50: the panel names the curve and offers Edit…; the Series style
    // card is not hoisted and no curve field is in the panel.
    await expect(page.locator(".qzk-inspector details[data-card-id='Series style']")).toHaveCount(0);
    await expect(selection.getByRole("button", { name: "Edit…" })).toBeVisible();

    // Click 2: Edit… opens the curve's popup; a colour, then Apply.
    await selection.getByRole("button", { name: "Edit…" }).click();
    const dialog = page.getByRole("dialog", { name: "Format curves" });
    await expect(dialog).toBeVisible();
    await dialog.getByTitle("Series 4").click();
    await applyPopup(dialog);
    const channel = Number(await selection.getByLabel("Select plot object").inputValue().then((v) => v.replace("series:", "")));
    await expect
      .poll(() => page.evaluate((ch) => (window as unknown as Qz).__qz.useApp.getState().seriesStyles[ch]?.color, channel))
      .toBe("--series-4");

    // Esc clears the selection and its halo.
    await page.locator(".qzk-stage").hover();
    await page.keyboard.press("Escape");
    await expect(page.locator(".qzk-selection-halo")).toHaveCount(0);
    await expect(selection.getByRole("status")).toHaveText("Nothing");

    // A legend row selects its curve and leaves it visible.
    const legendRow = page.locator(".qzk-stage .qzk-legend .it[data-channel]").first();
    await legendRow.locator(".qzk-legend-label").click();
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", /^series:/);
    expect(await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().hiddenChannels)).toEqual([]);
  });
  test("a click on the curve survives the graph being rebuilt by the font arriving after the hover (forced)", async ({ page }) => {
    // Hold the font file until the mouse is over the plot, then let it in: the rebuild lands between hover and click, the
    // ordering a loaded machine produced by chance. Without the retry the cursor point has no box ("geometry unavailable").
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/*.woff2", async (route) => { await held; await route.continue(); });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
    await waitForDatasetCount(page, 1);
    const over = page.locator(".qzk-stage .u-over");
    await expect(over).toBeVisible();
    await over.hover();
    await page.evaluate(() => { (window as unknown as { __over: Element | null }).__over = document.querySelector(".qzk-stage .u-over"); });
    release();
    await page.waitForFunction(() => document.querySelector(".qzk-stage .u-over") !== (window as unknown as { __over: Element | null }).__over);
    await clickOnTheCurve(page);
    await expect(page.getByRole("region", { name: "Selection" }).getByRole("status")).toContainText("Curve:");
  });
});
