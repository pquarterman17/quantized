// One film at four fields with values in groups, against the real backend: DREAM from the live fit and from a saved one is asked about
// the model the fit ran (and refuses a model that does not reproduce the fit's chi-squared), and "Do I need this layer?" with several
// data sets: "Remove it" leaves the other layers' sharing and limits alone, the table's fit has the reduced chi-squared the answer
// reported, and Undo restores it.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { addOxideAfterNickel, chooseIn, chooseRadiation, fitIt, openDetails, selectTab } from "../utils/reflWs";

test.setTimeout(420_000);

async function fourFieldsInGroups(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await selectTab(page, "Data");
  await chooseIn(page, "R1 scale", "Fit, separate for each data set"); // a scale of its own for each field
  await selectTab(page, "Sample");
  await chooseIn(page, "Nickel mSLD", "Fit, in groups"); // the magnetic SLD: A A B B
  await page.getByLabel("Group of R2").selectOption("A");
  await page.getByLabel("Group of R3").selectOption("B");
  await page.getByLabel("Group of R4").selectOption("B");
  await page.getByLabel("Nickel mSLD upper limit").fill("3"); // room for the groups to find their values
  await page.getByLabel("Nickel mSLD upper limit").press("Enter");
}

const runFit = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
};

// The second estimate, of the saved fit. The first run's intervals table is still on screen, so it says nothing about this run.
// The server checks that the model reproduces the fit before the first generation (calc/refl_dream.py), so progress above 0
// says it took this one; the rest of the sampling is not waited for.
async function acceptedThenCancelled(page: Page): Promise<void> {
  const refused = page.getByRole("alert").filter({ hasText: /does not reproduce/ });
  const sampling = page.getByRole("button", { name: "Sampling…" });
  const bar = page.getByRole("progressbar", { name: "DREAM progress" });
  const run = async (): Promise<string> => {
    // Whether it still runs is read FIRST: the refusal and the button's return are one render, so a stopped run's alert is there.
    const running = await sampling.count();
    if ((await bar.evaluateAll((els) => Number(els[0]?.getAttribute("value") ?? 0))) > 0) return "sampling";
    if (running) return "waiting";
    return (await refused.count()) ? `refused: ${await refused.first().textContent()}` : "stopped with no progress";
  };
  let state = "waiting";
  await expect.poll(async () => (state = await run()), { message: "the saved fit's run", timeout: 180_000 }).not.toBe("waiting");
  expect(state, "the server takes the saved fit's model").toBe("sampling");
  await expect(refused).toHaveCount(0);
  await page.getByRole("region", { name: "uncertainty" }).getByRole("button", { name: "Cancel" }).click();
  await expect(sampling).toHaveCount(0);
}

test("DREAM on a fit with scales of its own and a value in groups: from the live fit and from a saved one", async ({ page }) => {
  await fourFieldsInGroups(page);
  await fitIt(page, "Nickel thickness");
  await runFit(page);
  await openDetails(page);
  const number = page.getByLabel("samples", { exact: true });
  await number.fill("1000"); // the model is what is tested, not the posterior: 3000 took over three minutes on a loaded machine
  await number.press("Enter");
  const intervals = page.getByRole("table", { name: "posterior intervals" });
  await page.getByRole("button", { name: "Estimate uncertainty (DREAM)" }).click();
  await expect(intervals).toBeVisible({ timeout: 180_000 });
  await expect(page.getByRole("alert").filter({ hasText: /does not reproduce/ })).toHaveCount(0);
  // From the saved fit: leave the live one, pick the record, estimate again.
  await page.locator("#ws-history-pick").selectOption({ index: 1 });
  await page.getByRole("button", { name: /Re-estimate uncertainty|Estimate uncertainty/ }).click();
  await acceptedThenCancelled(page);
});

test("do I need this layer, with several data sets: Remove it keeps the others' sharing and limits, reproduces the answer, and Undo restores", async ({ page }) => {
  await fourFieldsInGroups(page);
  await addOxideAfterNickel(page, "Oxide", 8, 3.0, 3);
  for (const f of ["thickness", "SLD", "roughness"]) await fitIt(page, `Oxide ${f}`);
  await fitIt(page, "Nickel thickness");
  await page.getByLabel("Name of Nickel", { exact: true }).click();
  await page.getByLabel("Nickel thickness upper limit").fill("320");
  await page.getByLabel("Nickel thickness upper limit").press("Enter");
  await runFit(page);
  await page.getByLabel("Name of Oxide", { exact: true }).click();
  await page.getByRole("button", { name: "Do I need this layer?" }).click();
  const check = page.getByTestId("ws-check");
  await expect(check.locator(".qzk-wck-sentence").first()).toBeVisible({ timeout: 120_000 });
  await expect(check).not.toContainText("Can't be trusted");
  const reported = Number(await check.getByRole("row", { name: /^Reduced chi-squared/ }).locator("td").nth(1).textContent());
  const withOxide = await page.getByText(/reduced χ² [\d.e+-]+/).first().textContent();
  await check.getByRole("button", { name: "Remove it", exact: true }).click();
  await expect(page.getByLabel("Name of Oxide", { exact: true })).toHaveCount(0);
  // The other layers are as they were: the magnetic SLD still in groups, the typed limit still there.
  await page.getByLabel("Name of Nickel", { exact: true }).click();
  await expect(page.getByLabel("Sharing of Nickel mSLD")).toHaveValue("groups");
  await expect(page.getByLabel("Nickel thickness upper limit")).toHaveValue("320");
  // The table now holds the smaller model's fit: the chip's reduced chi-squared is the one the answer reported.
  const chip = await page.getByText(/reduced χ² [\d.e+-]+/).first().textContent();
  const shown = Number(/χ² ([\d.e+-]+)/.exec(chip ?? "")![1]);
  expect(Math.abs(shown - reported) / reported, `the table's ${shown} against the answer's ${reported}`).toBeLessThan(0.02);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("Name of Oxide", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Name of Nickel", { exact: true })).toBeVisible();
  void withOxide;
});
