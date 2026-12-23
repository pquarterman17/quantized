// "Do I need this layer?" against the real backend, on small synthetic neutron data of known truth (tools/make_layercheck_fixtures.py):
// 300 A of nickel on silicon with a 12 A oxide ("needed"), without one ("not needed"), with a 5 A one ("can't tell"). The answer's words,
// "Remove it" as one Undo step, an answer that says it is out of date, a fit too poor to judge, and Compare in Saved fits.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { addOxideAfterNickel, chooseRadiation, fitIt, selectTab } from "../utils/reflWs";

test.setTimeout(300_000);

async function open(page: Page, file: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await selectTab(page, "Sample");
}

const runFit = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
};

/** Nickel and an oxide layer, all their thickness, SLD and roughness fitted, fitted once; the oxide row left selected. */
async function fittedWithOxide(page: Page, file: string): Promise<void> {
  await open(page, file);
  await addOxideAfterNickel(page, "Oxide", 12, 3.0, 3);
  for (const layer of ["Oxide", "Nickel"]) for (const f of ["thickness", "SLD", "roughness"]) await fitIt(page, `${layer} ${f}`);
  await runFit(page);
  await page.getByLabel("Name of Oxide", { exact: true }).click();
}

const ask = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Do I need this layer?" }).click();
  await expect(page.getByTestId("ws-check").locator(".qzk-wck-sentence").first()).toBeVisible({ timeout: 90_000 });
};
const word = (page: Page) => page.getByTestId("ws-check").locator(".qzk-wck-word");

test.describe("do I need this layer", () => {
  test("a 12 A oxide is needed; the sentence uses the layer's name and the table has two rows", async ({ page }) => {
    await fittedWithOxide(page, "layercheck-oxide.refl");
    await ask(page);
    await expect(word(page)).toHaveText("Needed");
    const check = page.getByTestId("ws-check");
    await expect(check.locator(".qzk-wck-sentence").first()).toHaveText(/^Your data support Oxide \((clear|strong)\)\.$/);
    await expect(check).not.toContainText(/layer \d/i);
    await expect(check.getByRole("row")).toHaveCount(3); // the heading and the two rows
    await expect(check.getByRole("rowheader", { name: "Fitted values" })).toBeVisible();
    await expect(check.getByRole("rowheader", { name: "Reduced chi-squared" })).toBeVisible();
  });

  test("with no oxide in the data it is not needed; Remove it is one Undo step", async ({ page }) => {
    await fittedWithOxide(page, "layercheck-none.refl");
    await ask(page);
    await expect(word(page)).toHaveText("Not needed");
    const rows = page.getByTestId("ws-strip-layer");
    const before = await rows.count();
    await page.getByRole("button", { name: "Remove it", exact: true }).click();
    await expect(page.getByLabel("Name of Oxide", { exact: true })).toHaveCount(0);
    expect(await rows.count()).toBe(before - 1);
    const nickel = Number(await page.getByLabel("Nickel thickness", { exact: true }).inputValue());
    expect(Math.abs(nickel - 300), "the smaller model's fitted nickel").toBeLessThan(3);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByLabel("Name of Oxide", { exact: true })).toBeVisible();
    expect(await rows.count()).toBe(before);
  });

  test("a 5 A oxide is beyond these data: the answer is 'Can't tell'", async ({ page }) => {
    await fittedWithOxide(page, "layercheck-thin.refl");
    await ask(page);
    await expect(word(page)).toHaveText("Can't tell");
    await expect(page.getByTestId("ws-check").locator(".qzk-wck-sentence").first()).toHaveText(/^Your data can't tell whether Oxide is needed\./);
  });

  test("an edit after the check makes the answer say it is out of date, and Remove it waits", async ({ page }) => {
    await fittedWithOxide(page, "layercheck-none.refl");
    await ask(page);
    const cell = page.getByLabel("Nickel thickness", { exact: true });
    await cell.fill("310");
    await cell.press("Enter");
    await expect(page.getByText("Out of date: the table has changed since this check.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove it", exact: true })).toBeDisabled();
  });

  test("a fit too poor to judge: the button waits, with the reason on hover", async ({ page }) => {
    await open(page, "xrr-film.refl");
    await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
    await fitIt(page, "Nickel thickness");
    const button = page.getByRole("button", { name: "Do I need this layer?" });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("data-tip-desc", /Get a good fit first/);
  });

  test("Compare in Saved fits ranks two fits of the same data and refuses nothing it can rank", async ({ page }) => {
    await fittedWithOxide(page, "layercheck-none.refl");
    await ask(page);
    await page.getByRole("button", { name: "Remove it", exact: true }).click();
    await runFit(page);
    await page.getByRole("button", { name: /^Compare fits/ }).click();
    await page.getByRole("checkbox", { name: "Compare fit #1" }).check();
    await page.getByRole("checkbox", { name: "Compare fit #2" }).check();
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    const ranking = page.getByRole("table", { name: "Ranking" });
    await expect(ranking).toBeVisible({ timeout: 90_000 });
    await expect(ranking.getByRole("row")).toHaveCount(3);
    // The numbers on screen are the records' own: the list's reduced chi-squared and the ranking's agree for every fit.
    const listed = await page.getByTestId("ws-compare").locator("ul label").allTextContents();
    for (const line of listed) {
      const name = /(#\d+)/.exec(line)![1];
      const saved = Number(/χ² ([\d.e+-]+)/.exec(line)![1]);
      const ranked = Number(await ranking.getByRole("row", { name: new RegExp(`^${name}\\b`) }).locator("td").nth(1).textContent());
      expect(Math.abs(ranked - saved) / saved, `${name}: the ranking reproduces its saved fit`).toBeLessThan(2e-3);
    }
    // The data have no oxide: the smaller model is the best supported and the bigger one is no better, not "worse".
    const words = await ranking.locator("tbody tr").evaluateAll((rows) => rows.map((r) => [r.querySelector("th")?.textContent, r.querySelector("td.qzk-wck-word")?.textContent]));
    expect(words.find((w) => w[0] === "#2")?.[1]).toBe("Best supported");
    expect(words.find((w) => w[0] === "#1")?.[1]).toMatch(/^(As good, but|No better, with) \d+ more fitted values?$/);
    const free = await ranking.locator("tbody tr td:nth-child(2)").allTextContents();
    expect(Number(free[0])).toBeLessThanOrEqual(Number(free[1]));
  });
});
