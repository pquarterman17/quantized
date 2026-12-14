// Usability pass 4, in a real browser: (1) a log axis over ~600 decades still draws Y tick labels (uPlot skips an
// axis whose increment search finds nothing; its list stops at 5e32); (2) the Stat Stage's tool tray leaves the
// plot most of the height at the two small window sizes the pass measured (it left ~100 px of plot).

import { expect, test } from "@playwright/test";

import { installCanvasRecorder, type DrawOp } from "../utils/canvasRecorder";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test("a log Y axis spanning 1e-300 to 1e300 draws a thinned set of decade labels", async ({ page }) => {
  await installCanvasRecorder(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("log-extreme-span.csv"));
  await waitForDatasetCount(page, 1);
  await expect
    .poll(async () => {
      const texts = await page.evaluate(() => {
        const canvas = document.querySelector(".qzk-stage canvas") as HTMLCanvasElement;
        const log = (window as unknown as { __qzDraw: { log: (c: HTMLCanvasElement) => DrawOp[] } }).__qzDraw.log(canvas);
        return log.filter((op) => op.op === "text").map((op) => op.text ?? "");
      });
      return texts.filter((t) => t === "1" || /^10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(t)).length;
    })
    .toBeGreaterThanOrEqual(5);
});

for (const [width, height] of [[1024, 640], [1360, 768]] as const) {
  test(`the Stat Stage plot keeps most of the stage height at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("stat-same-unit.csv"));
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Toggle statistics view");
    await expect(page.getByRole("radiogroup", { name: "Plot mode" })).toBeVisible();
    const share = async () => {
      const stage = (await page.locator(".qzk-stage").first().boundingBox())!;
      const tray = (await page.locator(".qzk-float-tools").first().boundingBox())!;
      return (stage.y + stage.height - (tray.y + tray.height)) / stage.height; // the plot sits below the tray
    };
    await expect.poll(share).toBeGreaterThanOrEqual(0.5);
    // Opening every option stays under the cap: the plot keeps the larger share.
    await page.getByRole("button", { name: "Statistics plot options" }).click();
    await expect(page.getByRole("combobox", { name: "group by" })).toBeVisible();
    await expect.poll(share).toBeGreaterThanOrEqual(0.5);
  });
}

test("an import that skips an empty column names it; a binary file renamed .csv is refused", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("trailing-blank-column.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-toast", { hasText: "1 empty column skipped: column 3" })).toBeVisible();

  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("import-fail-binary.csv"));
  await expect(page.locator(".qzk-toast-alerts [role=alert]").first()).toContainText("binary");
});

test("per-channel box plot of channels in different units refuses, saying why", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv")); // ohm and V
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Toggle statistics view");
  await expect(page.getByTestId("stat-stage-error")).toContainText("different units");
});
