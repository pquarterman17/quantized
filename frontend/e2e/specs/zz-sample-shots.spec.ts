// TEMPORARY (lane refl-sample): both tabs, three sizes, two themes.
import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, runCaptured, selectTab } from "../utils/reflWs";

const OUT = process.env.QZ_SHOTS ?? "";
const SIZES = [[1100, 760], [1440, 900], [1920, 1080]] as const;

async function open(page: Page, file: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

async function theme(page: Page, t: "dark" | "light"): Promise<void> {
  await page.evaluate((v) => (window as unknown as { __qz: { useApp: { getState: () => { setTheme: (t: string) => void } } } }).__qz.useApp.getState().setTheme(v), t);
}

async function shoot(page: Page, scene: string): Promise<void> {
  for (const t of ["dark", "light"] as const) {
    await theme(page, t);
    for (const tab of ["Data", "Sample"] as const) {
      await selectTab(page, tab);
      for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${OUT}/${scene}-${tab}-${t}-${w}x${h}.png` });
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test.setTimeout(400_000);

test("xray film", async ({ page }) => {
  await open(page, "xrr-film.refl");
  await selectTab(page, "Sample");
  await chooseIn(page, "Nickel thickness", "Fit");
  await chooseIn(page, "Nickel roughness", "Fit");
  await runCaptured(page);
  await shoot(page, "xray");
});

test("four fields", async ({ page }) => {
  await open(page, "pnr-four-fields.refl");
  await chooseRadiation(page, "Neutron");
  await chooseIn(page, "Nickel thickness", "Fit, one value for all data");
  await chooseIn(page, "Nickel mSLD", "Fit, in groups");
  await page.getByLabel("Group of R2").selectOption("A");
  await page.getByLabel("Group of R3").selectOption("B");
  await page.getByLabel("Group of R4").selectOption("B");
  await page.getByLabel("Nickel mSLD maximum").fill("3");
  await page.getByLabel("Nickel mSLD maximum").press("Enter");
  await selectTab(page, "Data");
  await chooseIn(page, "R1 scale", "Fit, separate for each data set");
  await selectTab(page, "Sample");
  await runCaptured(page);
  await shoot(page, "four");
});
