// After a SUCCESSFUL Curie-Weiss fit the app focuses the fit's output worksheet. The pane used to judge THAT sheet as a fit
// input and put an orange "Cannot identify the selected response ..." beside the good result. A caution must be about the
// result in front of the user: the output sheet gets a plain note instead.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

test("no orange caution beside a successful Curie-Weiss result", async ({ page }) => {
  const rows = ["T (K),chi (cm3/mol)"];
  for (let t = 20; t <= 300; t += 5) rows.push(`${t},${1.2 / (t + 15)}`);
  const file = path.join(mkdtempSync(path.join(tmpdir(), "qz-u12-")), "cw-molar.csv");
  writeFileSync(file, rows.join("\n") + "\n");
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), file);
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Background, units and Curie-Weiss…");
  const win = page.locator(".qzk-win, [role=dialog], .qzk-toolwin").filter({ has: page.getByRole("button", { name: /Create Curie/ }) }).first();
  await page.getByText("Curie–Weiss", { exact: true }).first().click().catch(() => undefined);
  await page.getByRole("button", { name: /Create Curie/ }).click();
  await expect(page.getByText(/θ.*CW.*=.*-15/)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("u12-cw-after.png") });
  await expect(page.getByText(/Cannot identify the selected response/)).toHaveCount(0);
  await expect(page.locator("[data-cw-output-note]")).toBeVisible();
  void win;
});
