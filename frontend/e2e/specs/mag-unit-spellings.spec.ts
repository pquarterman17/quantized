// One unit, however it is spelled: "emu/cm3" is emu/cm³ in Internal field, "memu" is a raw moment in Units with its own
// factor, and a column with no unit is never assumed to be emu. Numbers are the hand calculation (sphere, N = 1/3:
// H_int = H - 4π/3·M in Oe for M in emu/cm³; 5000 memu = 5 emu over 2 mg = 2500 emu/g).

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => { await classicLayout(page); });
const OUT = process.env.QZ_S11_PICS ?? "";
const H = [-3000, -1000, 0, 1000, 3000];

async function open(page: Page, name: string, header: string, m: number[]) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "qz-s11-")), name);
  writeFileSync(file, `${header}\n${H.map((h, i) => `${h},${m[i]}`).join("\n")}\n`);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), file);
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Background, units and Curie-Weiss…");
  return page.locator(".qzk-win").filter({ has: page.getByText("Internal field", { exact: true }) }).first();
}
const lastSheet = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __qz: { useApp: { getState: () => { datasets: { data: { time: number[]; values: number[][]; units: string[] } }[] } } } }).__qz.useApp.getState();
  const d = s.datasets.at(-1)!;
  return { n: s.datasets.length, x: d.data.time, y: d.data.values.map((r) => r[0]!), units: d.data.units };
});

for (const unit of ["emu/cm3", "emu/cc", "emu cm-3"]) {
  test(`Internal field reads "${unit}" as emu/cm³ and gives H - 4π/3·M`, async ({ page }) => {
    const win = await open(page, "loop.csv", `Field (Oe),Magnetization (${unit})`, [-900, -500, 0, 500, 900]);
    await win.getByText("Internal field", { exact: true }).click();
    await win.locator("#mag-demag-shape").selectOption({ label: "Sphere" });
    await expect(win.getByRole("button", { name: /Create internal-field/ })).toBeEnabled();
    await win.getByRole("button", { name: /Create internal-field/ }).click();
    await expect(win.getByText(/Applied N = 0.3333/)).toBeVisible();
    const out = await lastSheet(page);
    expect(out.n).toBe(2);
    expect(out.x[4]).toBeCloseTo(3000 - (4 * Math.PI / 3) * 900, 6); // -769.911
    expect(out.x[3]).toBeCloseTo(1000 - (4 * Math.PI / 3) * 500, 6); // -1094.395
    if (OUT && unit === "emu/cc") await page.screenshot({ path: path.join(OUT, "units-demag-emucc.png") });
  });
}

test("Units normalizes a memu column: 5000 memu / 2 mg = 2500 emu/g, and says nothing is 'already normalized'", async ({ page }) => {
  const win = await open(page, "memu.csv", "Field (Oe),Moment (memu)", [-5000, -1000, 0, 1000, 5000]);
  await win.getByText("Units", { exact: true }).click();
  await win.locator("#mag-norm-basis").selectOption({ label: "Mass" });
  await win.locator("#mag-norm-mass").fill("2");
  await win.getByLabel("Sample mass unit").selectOption("mg");
  await expect(win.getByText(/already normalized/)).toHaveCount(0);
  await expect(win.getByText("Factor")).toBeVisible();
  await win.getByRole("button", { name: /Apply/ }).click();
  await waitForDatasetCount(page, 2);
  const out = await lastSheet(page);
  expect(out.units).toEqual(["emu/g"]);
  expect(out.y[4]).toBeCloseTo(2500, 6);
  expect(out.y[0]).toBeCloseTo(-2500, 6);
  if (OUT) await page.screenshot({ path: path.join(OUT, "units-memu-mass.png") });
});

test("an unknown unit is refused as unknown; a column with no unit asks, and Apply waits for the answer", async ({ page }) => {
  const win = await open(page, "cts.csv", "Field (Oe),Moment (cts)", [1, 2, 3, 4, 5]);
  await win.getByText("Units", { exact: true }).click();
  await win.locator("#mag-norm-basis").selectOption({ label: "Mass" });
  await win.locator("#mag-norm-mass").fill("2");
  await expect(win.getByText(/"cts" is not one this tool knows/).first()).toBeVisible();
  await expect(win.getByText(/already normalized/)).toHaveCount(0);

  await page.reload();
  const win2 = await open(page, "blank.csv", "Field (Oe),Moment", [1000, 2000, 3000, 4000, 5000]);
  await win2.getByText("Units", { exact: true }).click();
  await expect(win2.getByLabel("Moment unit of this column")).toBeVisible();
  await win2.locator("#mag-norm-basis").selectOption({ label: "Mass" });
  await win2.locator("#mag-norm-mass").fill("2");
  const apply = win2.getByRole("button", { name: /Apply/ });
  await expect(apply).toBeDisabled();
  await expect(win2.getByText(/no unit/).first()).toBeVisible();
  if (OUT) await page.screenshot({ path: path.join(OUT, "units-blank-asks.png") });
  await win2.getByLabel("Moment unit of this column").selectOption("emu");
  await expect(apply).toBeEnabled();
  await apply.click();
  await waitForDatasetCount(page, 2);
  const out = await lastSheet(page);
  expect(out.units).toEqual(["emu/g"]);
  expect(out.y[4]).toBeCloseTo(5000 / 0.002, 3); // 5000 emu / 2 mg, as the user declared
});
