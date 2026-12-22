// The value menu against the real engine: one film at four fields. Each way of sharing the magnetic SLD is chosen in the menu,
// a real fit is run, and the request the screen sent and the engine's answer are checked against what the menu says: the number of
// free parameters and which data sets end with the same value.

import { expect, test, type Page, type Response } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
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
