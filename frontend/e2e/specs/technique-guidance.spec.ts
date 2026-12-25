// Technique guidance (GUI redesign 6.3): a file whose import records no
// technique is asked about, not guessed; the answer is saved on the dataset and
// the status-bar chip opens its tools. A command that cannot act links to the
// step that fixes it.

import { expect, test } from "@playwright/test";

import { chooseFiles } from "../utils/fileChooser";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";

const LOOP = "Field (Oe),Moment (emu)\n-100,-1\n0,0\n100,1\n200,1.5\n";

const override = () =>
  (window as unknown as { __qz: { useApp: { getState: () => { datasets: { data: { metadata: Record<string, unknown> } }[] } } } }).__qz.useApp.getState()
    .datasets[0]!.data.metadata["technique_override"] ?? null;

test("an unidentified import asks what it is, and the chip opens its tools @core", async ({ page }) => {
  await gotoApp(page);
  await chooseFiles(page, () => page.getByRole("region", { name: "Empty project" }).getByRole("button", { name: /^Import data…/ }).click(), {
    name: "loop.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(LOOP),
  });
  await waitForDatasetCount(page, 1);

  const ask = page.getByRole("region", { name: "What is this data?" });
  await expect(ask).toBeVisible();
  await expect(page.getByRole("button", { name: "Technique: Unknown" })).toBeVisible();
  expect(await page.evaluate(override)).toBeNull(); // never a silent guess

  await ask.getByRole("button", { name: "Magnetization vs field" }).click();
  await expect(ask).toHaveCount(0);
  const chip = page.getByRole("button", { name: "Technique: Magnetometry" });
  await expect(chip).toBeFocused();
  expect(await page.evaluate(override)).toBe("magnetometry.mvsh");

  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Technique" });
  await expect(menu.getByRole("menuitem", { name: /Hysteresis/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Curve fit/ })).toBeVisible(); // general tools stay listed
  await page.keyboard.press("Escape");
  await expect(chip).toBeFocused();
});

test("a menu that needs data links to importing it", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await page.getByRole("menubar").getByRole("menuitem", { name: "Plot", exact: true }).click();
  const fix = page.getByRole("menu", { name: "Plot" }).getByRole("menuitem", { name: "Import data…" });
  await expect(fix).toBeVisible();
  await chooseFiles(page, () => fix.click(), { name: "loop.csv", mimeType: "text/csv", buffer: Buffer.from(LOOP) });
  await waitForDatasetCount(page, 1);
});
