// The value menu against the real engine: one film at four fields. Each way of sharing the magnetic SLD is chosen in the menu,
// a real fit is run, and the request the screen sent and the engine's answer are checked against what the menu says: the number of
// free parameters and which data sets end with the same value.

import { expect, test, type Page, type Response } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { chooseFiles } from "../utils/fileChooser";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

interface Wire {
  name: string;
  value: number;
  vary: boolean;
  tie: string | null;
  expr?: string | null;
}
interface Done {
  request: Wire[];
  nFree: number;
  values: Map<string, number>;
  ties: Map<string, string | null>;
}

async function openFilm(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await page.getByRole("radio", { name: "Neutron" }).click();
  for (let k = 0; k < 3; k++) await page.getByRole("button", { name: "Add a data set" }).click();
  for (let i = 2; i < 8; i++) await page.getByLabel(`data set ${i + 1} sample`).selectOption(`S${Math.floor(i / 2) + 1}`);
}

/** Run the fit and hand back what was sent and what the engine answered. */
async function fit(page: Page): Promise<Done> {
  let request: Wire[] = [];
  const onReq = (r: { url(): string; method(): string; postData(): string | null }): void => {
    if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) request = (JSON.parse(r.postData() ?? "{}") as { parameters: Wire[] }).parameters;
  };
  let result: { n_free: number; parameters: (Wire & { stderr: number | null })[] } | null = null;
  const onRes = async (r: Response): Promise<void> => {
    if (!/\/api\/jobs\/[^/]+\/result$/.test(r.url()) || r.request().method() !== "GET") return;
    try {
      const j = (await r.json()) as { result?: typeof result };
      if (j.result) result = j.result;
    } catch {
      /* not a job answer */
    }
  };
  page.on("request", onReq);
  page.on("response", onRes);
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
  page.off("request", onReq);
  page.off("response", onRes);
  expect(result, "the engine's answer").not.toBeNull();
  const r = result as unknown as NonNullable<typeof result>;
  return { request, nFree: r.n_free, values: new Map(r.parameters.map((p) => [p.name, p.value])), ties: new Map(r.parameters.map((p) => [p.name, p.tie])) };
}

/** What the request itself asks the engine to move: free, not tied, not an expression. */
const freeCells = (w: Wire[], field: string): string[] => w.filter((p) => p.vary && !p.tie && !p.expr && p.name.endsWith(`.${field}`)).map((p) => p.name).sort();

async function choose(page: Page, cell: string, option: string): Promise<void> {
  const mark = page.getByRole("button", { name: new RegExp(`^${cell} (fixed|fitted.*)$`) });
  if ((await mark.getAttribute("aria-expanded")) !== "true") await mark.click();
  await page.getByRole("group", { name: `How ${cell} is fitted` }).getByRole("button", { name: option }).click();
}

test.describe("value menu against the engine", () => {
  test.setTimeout(400_000);

  test("fixed, one value, separate, groups: free parameters and equalities", async ({ page }) => {
    await openFilm(page);
    const base = await fit(page);
    expect(freeCells(base.request, "msld")).toEqual([]);

    await choose(page, "Nickel mSLD", "Fit, one value for all data");
    const one = await fit(page);
    expect(freeCells(one.request, "msld")).toEqual(["L1.msld"]);
    expect(one.nFree).toBe(base.nFree + 1);
    expect(one.request.filter((p) => /^S\d\.L1\.msld$/.test(p.name))).toEqual([]);

    await choose(page, "Nickel mSLD", "Fit, separate for each data set");
    // The engine's default upper limit of a magnetic SLD is 1e-6: the strongest field needs more room (limits are in the menu).
    await page.getByLabel("Nickel mSLD maximum").fill("3");
    await page.getByLabel("Nickel mSLD maximum").press("Enter");
    const sep = await fit(page);
    expect(sep.request.filter((p) => p.name.endsWith("L1.msld")).map((p) => (p as Wire & { max: number }).max)).toEqual([3e-6, 3e-6, 3e-6, 3e-6]);
    expect(freeCells(sep.request, "msld")).toEqual(["L1.msld", "S2.L1.msld", "S3.L1.msld", "S4.L1.msld"]);
    expect(sep.nFree).toBe(base.nFree + 4);
    const found = ["L1.msld", "S2.L1.msld", "S3.L1.msld", "S4.L1.msld"].map((n) => sep.values.get(n) as number);
    // The fixture's own truth (its header): the four fields' magnetic SLDs.
    [1.4e-6, 1.1e-6, 6e-7, 2e-7].forEach((truth, k) => expect(Math.abs(found[k] - truth), `field ${k + 1}`).toBeLessThan(0.15 * truth));

    await choose(page, "Nickel mSLD", "Fit, in groups");
    await page.getByLabel("Group of Data set 2").selectOption("A");
    await page.getByLabel("Group of Data set 3").selectOption("B");
    await page.getByLabel("Group of Data set 4").selectOption("B");
    const groups = await fit(page);
    expect(freeCells(groups.request, "msld")).toEqual(["L1.msld", "S3.L1.msld"]);
    expect(groups.nFree).toBe(base.nFree + 2);
    expect(groups.ties.get("S2.L1.msld")).toBe("L1.msld");
    expect(groups.ties.get("S4.L1.msld")).toBe("S3.L1.msld");
    expect(groups.values.get("S2.L1.msld")).toBe(groups.values.get("L1.msld"));
    expect(groups.values.get("S4.L1.msld")).toBe(groups.values.get("S3.L1.msld"));
    expect(groups.values.get("L1.msld")).not.toBe(groups.values.get("S3.L1.msld"));

    await choose(page, "Nickel mSLD", "Fixed");
    const fixed = await fit(page);
    expect(freeCells(fixed.request, "msld")).toEqual([]);
    expect(fixed.nFree).toBe(base.nFree);
  });

  test("the thickness shared by all four fields: one free parameter", async ({ page }) => {
    await openFilm(page);
    await choose(page, "Nickel thickness", "Fit, one value for all data");
    const r = await fit(page);
    expect(freeCells(r.request, "thickness")).toEqual(["L1.thickness"]);
    expect(r.request.some((p) => /^S\d\.L1\.thickness$/.test(p.name))).toBe(false);
  });
});

/** The number the table shows for one data set: press its "Show values for" button and read the cell. */
async function shown(page: Page, set: string, label: string): Promise<number> {
  const button = page.getByRole("group", { name: "Show values for" }).getByRole("button", { name: set });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  return Number(await page.getByLabel(label, { exact: true }).first().inputValue());
}

/** Every data set's number, one after the other (they share one table). */
async function shownAll(page: Page, label: string): Promise<number[]> {
  const out: number[] = [];
  for (const set of SETS) out.push(await shown(page, set, label));
  return out;
}

const SETS = ["Data set 1", "Data set 2", "Data set 3", "Data set 4"];

test.describe("the path a user takes", () => {
  test.setTimeout(400_000);

  test("one thickness for all, magnetic SLD in groups A A B B, fit, save, open: the same numbers", async ({ page, browser }) => {
    await openFilm(page);
    await choose(page, "Nickel thickness", "Fit, one value for all data");
    await choose(page, "Nickel mSLD", "Fit, in groups");
    await page.getByLabel("Group of Data set 2").selectOption("A");
    await page.getByLabel("Group of Data set 3").selectOption("B");
    await page.getByLabel("Group of Data set 4").selectOption("B");
    await page.getByLabel("Nickel mSLD maximum").fill("3");
    await page.getByLabel("Nickel mSLD maximum").press("Enter");

    // What the screen shows is what is sent: each data set's cell against the request's row of that data set.
    const before = await shownAll(page, "Nickel mSLD");
    expect(before[0]).toBe(before[1]);
    expect(before[2]).toBe(before[3]);
    const done = await fit(page);
    const wire = (n: string): number => (done.request.find((p) => p.name === n)?.value ?? Number.NaN) * 1e6;
    ["L1.msld", "S2.L1.msld", "S3.L1.msld", "S4.L1.msld"].forEach((n, k) => expect(before[k]).toBeCloseTo(wire(n), 3));
    expect(freeCells(done.request, "msld")).toEqual(["L1.msld", "S3.L1.msld"]);
    expect(freeCells(done.request, "thickness")).toEqual(["L1.thickness"]);

    // The engine's numbers, into the table.
    await page.getByRole("button", { name: "Apply to model" }).click();
    const after = await shownAll(page, "Nickel mSLD");
    expect(after[0]).toBe(after[1]);
    expect(after[2]).toBe(after[3]);
    expect(after[0]).not.toBe(after[2]);
    const mine = (done.values.get("L1.msld") as number) * 1e6;
    expect(Math.abs(after[0] - mine)).toBeLessThan(0.01);
    const thickness = await shown(page, SETS[3], "Nickel thickness");
    expect(thickness).toBeCloseTo(done.values.get("L1.thickness") as number, 0);

    // Save the project, open it in a fresh browser, restore the fit's setup: the same numbers, the same groups.
    await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
    const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
    const path = await saved.path();
    const context = await browser.newContext();
    const fresh = await context.newPage();
    await fresh.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(fresh);
    await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
    await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
    await waitForDatasetCount(fresh, 1);
    await runPaletteCommand(fresh, "Reflectometry workspace…");
    await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
    // Restore setup brings back what the fit started from (its groups, its limits); Apply puts the fit's numbers in.
    await fresh.getByRole("button", { name: "Restore setup" }).click();
    await fresh.getByRole("button", { name: "Apply to model" }).click();
    const again = await shownAll(fresh, "Nickel mSLD");
    again.forEach((v, k) => expect(v, `data set ${k + 1} after reopening`).toBeCloseTo(after[k], 3));
    await fresh.getByRole("button", { name: /Nickel mSLD fitted in groups$/ }).click();
    await expect(fresh.getByLabel("Group of Data set 2")).toHaveValue("A");
    await expect(fresh.getByLabel("Group of Data set 3")).toHaveValue("B");
    await expect(fresh.getByLabel("Group of Data set 4")).toHaveValue("B");
    expect(await shown(fresh, SETS[2], "Nickel thickness")).toBeCloseTo(thickness, 3);
    await context.close();
  });
});
