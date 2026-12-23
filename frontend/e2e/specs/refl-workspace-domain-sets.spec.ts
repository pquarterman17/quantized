// A magnetic domain fitted together with two data sets (two fields of one film), through the screen and a real fit. Synthetic data,
// truth in the fixture's header: 300 A film, magnetic SLD 1.4 (first field) and 0.9 (second), the second domain covers 30 % of the
// area with a moment of -0.8 times the first domain's at the first field and 0.4 at the second, along the guide field.
// Each state of the moment's menu is checked against the engine's own free count; the separate state is fitted and recovered.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, runCaptured, selectTab } from "../utils/reflWs";

async function type(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

test.describe("a magnetic domain with two data sets", () => {
  test.setTimeout(420_000);

  test("each state of the moment against the engine's count, then the two moments recovered", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("synthetic-domains.refl"), "text/plain");
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Reflectometry workspace…");
    await expect(page.getByTestId("ws-r-plot")).toBeVisible();
    await expect(page.getByTestId("ws-data-set")).toHaveCount(2);
    await chooseRadiation(page, "Neutron");
    await selectTab(page, "Sample");
    await type(page, "Nickel thickness", "300");
    await type(page, "Nickel mSLD", "1.4");
    await page.getByLabel("Second stack starts as").selectOption("domain");
    await page.getByRole("checkbox", { name: /Second domain/ }).check();
    await type(page, "Share of the area", "0.3");
    await type(page, "Angle from the field (degrees)", "0");

    // Share fixed (the truth), moment fitted as one value for both fields: the engine counts one free moment.
    await chooseIn(page, "Share of the area", "Fixed");
    await chooseIn(page, "Moment, relative to the first domain", "Fit, one value for all data");
    await type(page, "Moment, relative to the first domain", "-0.3");
    const shared = await runCaptured(page);
    const moments = (c: typeof shared): string[] => c.request.filter((p) => /moment_scale/.test(p.name) && p.vary && !p.tie).map((p) => p.name).sort();
    expect(moments(shared)).toEqual(["mix.moment_scale"]);
    expect(shared.nFree).toBe(1 + shared.request.filter((p) => p.vary && !p.tie && !/moment_scale/.test(p.name)).length);

    // Separate for each data set: two moments, each recovered (the second field's film has its own magnetic SLD, fitted too).
    await chooseIn(page, "Moment, relative to the first domain", "Fit, separate for each data set");
    await chooseIn(page, "Nickel mSLD", "Fit, separate for each data set");
    // Start each data set near (not at) its truth: the typed number goes to the data set the table shows.
    const show = page.getByRole("group", { name: "Show values for" });
    await type(page, "Moment, relative to the first domain", "-0.6");
    await show.getByRole("button", { name: "F2", exact: true }).click();
    await type(page, "Nickel mSLD", "1.0");
    await type(page, "Moment, relative to the first domain", "0.2");
    const sep = await runCaptured(page);
    expect(moments(sep)).toEqual(["S2.mix.moment_scale", "mix.moment_scale"]);
    expect(sep.nFree).toBe(sep.request.filter((p) => p.vary && !p.tie).length);
    const m1 = sep.values.get("mix.moment_scale")!;
    const m2 = sep.values.get("S2.mix.moment_scale")!;
    expect(Math.abs(m1.value + 0.8), `first ${m1.value} ± ${m1.stderr}`).toBeLessThan(3 * (m1.stderr as number));
    expect(Math.abs(m2.value - 0.4), `second ${m2.value} ± ${m2.stderr}`).toBeLessThan(3 * (m2.stderr as number));
    expect(sep.reduced).toBeLessThan(1.6);
    // The second domain's copy of the second field's film value follows it (a tie, not a free value).
    expect(sep.request.find((p) => p.name === "S2.B.L1.msld")?.tie).toBe("S2.L1.msld");
  });
});
