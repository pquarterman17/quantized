// An FFT of a worksheet with an excluded row: the row is left out by default, which opens a gap in an evenly sampled X, and the
// message says that, and names both ways out. Both work: resampling interpolates the gap, "Use excluded/filtered rows" reads the row.

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 900 } });
const OUT = process.env.QZ_S11_PICS ?? "";

async function open(page: Page): Promise<void> {
  const csv = test.info().outputPath("sine.csv");
  writeFileSync(csv, ["x,y", ...Array.from({ length: 64 }, (_v, i) => `${i * 0.5},${Math.sin(2 * Math.PI * 0.125 * i * 0.5)}`)].join("\n"));
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), csv);
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { activeId: string; setRowsExcluded: (id: string, r: number[]) => void } } } }).__qz.useApp.getState();
    s.setRowsExcluded(s.activeId, [20]);
  });
  await runPaletteCommand(page, "Signal processing…");
  await page.getByRole("combobox", { name: "Operation", exact: true }).selectOption("fft");
}

test("the message names the excluded row as the cause and both ways out, and each way works", async ({ page }) => {
  await open(page);
  const alert = page.getByRole("alert").filter({ hasText: "X spacing is not uniform" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("1 excluded or filtered-out row is left out of this run");
  await expect(alert).toContainText("worksheet itself is evenly spaced");
  await expect(alert).toContainText("Resample an irregular monotonic X grid");
  await expect(alert).toContainText("Use excluded/filtered rows");
  if (OUT) { await alert.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${OUT}/fft-excluded-message.png` }); }

  // way 1: resample
  await page.getByRole("checkbox", { name: /Resample an irregular/ }).check();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create new worksheet" })).toBeEnabled();
  await page.getByRole("checkbox", { name: /Resample an irregular/ }).uncheck();
  await expect(alert).toBeVisible();

  // way 2: read every row
  await page.getByRole("checkbox", { name: "Use excluded/filtered rows" }).check();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create new worksheet" })).toBeEnabled();
  await page.getByRole("button", { name: "Create new worksheet" }).click();
  await waitForDatasetCount(page, 2);
});
