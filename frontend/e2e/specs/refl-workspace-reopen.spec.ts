// The reflectometry workspace's paths that go through a file: a refl1d slabs file loaded as the layer
// model, and a saved project reopened in a FRESH browser with its fits (File > Save workspace as, File >
// Open workspace). Three kinds of saved fit come back with their values and each channel's sample:
//   * version 1: one sample, no constraints (written exactly as it always was);
//   * version 2: two samples, one of them with its own film thickness;
//   * a mixture of two stacks (second stack, its share and its own film thickness).
// "Restore setup" on the saved fit puts the model back; the checks read what the user would read.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { sampleTabFirst, expectSpins, selectTab, splitOffCrossSection } from "../utils/reflWs";

type Qz = { __qz: { useApp: { getState: () => { datasets: { reflFits?: { version: number; request: { channels: { sample?: string }[] } }[] }[] } } } };

const value = async (page: Page, label: string | RegExp): Promise<string> => page.getByLabel(label, { exact: typeof label === "string" }).first().inputValue();

async function setNumber(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

async function openWorkspace(page: Page, file: string): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

async function runFit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 90_000 });
}

const records = (page: Page) => page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().datasets[0]?.reflFits?.map((r) => ({ version: r.version, samples: r.request.channels.map((c) => c.sample ?? null) })) ?? []);

/** Save the project through the File menu and open it in a fresh browser; the workspace is opened there on the saved fit. */
async function reopen(page: Page, browser: Browser, classic: boolean): Promise<Page> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const path = await saved.path();
  expect(path, "the .dwk download completed").toBeTruthy();
  const context = await browser.newContext();
  const fresh = await context.newPage();
  if (classic) await classicLayout(fresh);
  await sampleTabFirst(fresh);
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 1);
  await runPaletteCommand(fresh, "Reflectometry workspace…");
  await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
  return fresh;
}

for (const layout of ["windows", "classic"] as const) {
  test.describe(`${layout} layout`, () => {
    test.setTimeout(240_000);
    test.beforeEach(async ({ page }) => {
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("a refl1d slabs file becomes the layer model", async ({ page }) => {
      await openWorkspace(page, "xrr-film.refl");
      await page.locator('input[type="file"][aria-label="Load layers from refl1d slabs"]').first().setInputFiles(fixturePath("film-slabs.txt"));
      await expect(page.getByText(/4 layers loaded/)).toBeVisible();
      // listed from the ambient down: air, a 100 A film (SLD 3.9), a 60 A film (3.49), the substrate (2.069)
      await expect(page.getByLabel("Layers", { exact: true }).getByRole("row")).toHaveCount(1 + 4);
      expect(await value(page, "Layer 1 thickness")).toBe("100");
      expect(await value(page, "Layer 1 SLD")).toBe("3.9");
      expect(await value(page, "Layer 2 thickness")).toBe("60");
      expect(await value(page, "Substrate SLD")).toBe("2.069");
      await expect(page.getByTestId("ws-r-plot")).toBeVisible();
    });

    test("version 1 fit: one sample, reopened in a fresh browser", async ({ page, browser }) => {
      await openWorkspace(page, "xrr-film.refl");
      await setNumber(page, "Nickel thickness", "300");
      await runFit(page);
      expect(await records(page)).toEqual([{ version: 1, samples: [null] }]);
      const fresh = await reopen(page, browser, layout === "classic");
      expect(await records(fresh)).toEqual([{ version: 1, samples: [null] }]);
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      expect(await value(fresh, "Nickel thickness")).toBe("300");
      await expectSpins(fresh, ["none"]);
      await fresh.context().close();
    });

    test("version 2 fit: two samples, each channel's sample comes back", async ({ page, browser }) => {
      await openWorkspace(page, "pnr-two-spin.refl");
      await splitOffCrossSection(page, 1); // the -- curve is a data set of its own
      await setNumber(page, "Nickel thickness", "250");
      // Each data set its own thickness: the menu's "separate", then the second data set's number.
      await page.getByRole("button", { name: "Nickel thickness fixed" }).click();
      await page.getByRole("group", { name: "How Nickel thickness is fitted" }).getByRole("button", { name: /separate for each data set/ }).click();
      await page.getByRole("group", { name: "Show values for" }).getByRole("button").nth(1).click();
      await setNumber(page, "Nickel thickness", "150");
      await runFit(page);
      expect(await records(page)).toEqual([{ version: 2, samples: ["S1", "S2"] }]);
      const fresh = await reopen(page, browser, layout === "classic");
      expect(await records(fresh)).toEqual([{ version: 2, samples: ["S1", "S2"] }]);
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await expectSpins(fresh, ["+", "-"]);
      await selectTab(fresh, "Data");
      await expect(fresh.getByTestId("ws-data-set")).toHaveCount(2);
      await selectTab(fresh, "Sample");
      const sets = fresh.getByRole("group", { name: "Show values for" }).getByRole("button");
      await sets.nth(0).click();
      expect(await value(fresh, "Nickel thickness")).toBe("250");
      await sets.nth(1).click();
      expect(await value(fresh, "Nickel thickness")).toBe("150");
      await fresh.context().close();
    });

    test("mixture fit: the second stack and its share come back", async ({ page, browser }) => {
      await openWorkspace(page, "xrr-film.refl");
      await page.getByLabel("Second stack starts as").selectOption("copy");
      await page.getByRole("checkbox", { name: /Second domain/ }).check();
      const second = page.getByLabel("Second stack layers", { exact: true });
      await expect(second).toBeVisible();
      const film = second.getByRole("textbox", { name: "Nickel thickness", exact: true });
      await film.fill("80");
      await film.press("Enter");
      await setNumber(page, "Share of the beam on the second stack", "0.35");
      await runFit(page);
      const fresh = await reopen(page, browser, layout === "classic");
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await expect(fresh.getByRole("checkbox", { name: /Second domain/ })).toBeChecked();
      expect(await value(fresh, "Share of the beam on the second stack")).toBe("0.35");
      expect(await fresh.getByLabel("Second stack layers", { exact: true }).getByRole("textbox", { name: "Nickel thickness", exact: true }).inputValue()).toBe("80");
      await fresh.context().close();
    });
  });
}
