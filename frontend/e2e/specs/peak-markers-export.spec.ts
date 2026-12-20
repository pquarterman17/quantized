// Peak markers on an exported figure: an option in the Export dialog, off by default, against the REAL
// backend. Off: the fit curve alone. On: the same dots whether the Peaks window is open or closed (closing
// it takes them off the screen, and used to take them out of the export too). Pictures are for looking at.

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const peaksWin = (page: Page) => page.locator(".qzk-win").filter({ has: page.getByText("Peaks", { exact: true }) }).first();

interface Body { dataset: { time: number[]; values: (number | null)[][]; labels: string[] } }

const exportWin = (page: Page) => page.locator(".qzk-win").filter({ has: page.getByText(/^Export figure/) }).first();

/** Export from the export window with the markers on or off (null: leave the box as it is); the dots the request carries. */
async function exportWith(page: Page, markers: boolean | null, name: string): Promise<{ labels: string[]; dots: [number, number][] }> {
  const box = exportWin(page).getByRole("checkbox", { name: "Peak markers" });
  await expect(box).toBeVisible();
  if (markers === null) await expect(box).not.toBeChecked();
  else await box.setChecked(markers);
  const go = exportWin(page).getByRole("button", { name: /^Export/ }).last();
  await expect(go).toBeEnabled();
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/export/figure");
  await go.click();
  const request = await sent;
  const body = request.postDataJSON() as Body;
  const png = await page.request.post(request.url(), { data: { ...body, fmt: "png", dpi: 150 } });
  expect(png.ok()).toBe(true);
  writeFileSync(test.info().outputPath(`${name}.png`), await png.body());
  const k = body.dataset.labels.indexOf("peaks");
  const dots = k < 0 ? [] : body.dataset.values.flatMap((row, i): [number, number][] => (typeof row[k] === "number" ? [[body.dataset.time[i]!, row[k] as number]] : []));
  return { labels: body.dataset.labels, dots };
}

test("the Export dialog draws the peak markers when asked, with the Peaks window open or closed", async ({ page }) => {
  test.setTimeout(90_000);
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("transmittance-bands.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Find peaks…");
  await peaksWin(page).getByRole("button", { name: "Fit all together" }).click();
  await expect(peaksWin(page).getByRole("table", { name: "fitted peaks" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("screen.png") });

  await runPaletteCommand(page, "Export figure…");
  const off = await exportWith(page, null, "off");
  expect(off.labels).toContain("fit");
  expect(off.labels).not.toContain("peaks");
  const open = await exportWith(page, true, "open");
  await expect(page.getByAltText("figure preview")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("export-window.png") });
  expect(open.dots).toHaveLength(3);
  [750, 1450, 2920].forEach((c) => expect(open.dots.some(([x]) => Math.abs(x - c) < 10), `a dot at ${c}`).toBe(true));

  await peaksWin(page).getByRole("button", { name: /close/i }).first().click();
  await expect(peaksWin(page)).toHaveCount(0);
  const closed = await exportWith(page, true, "closed"); // the choice was remembered
  expect(closed.dots.map(([x]) => x)).toEqual(open.dots.map(([x]) => x));
  closed.dots.forEach(([, y], i) => expect(y).toBeCloseTo(open.dots[i]![1], 6));
});
