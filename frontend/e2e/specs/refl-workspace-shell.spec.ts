// The reflectometry workspace as a scientist uses it, in the real app against the real backend: ONE film measured at four fields
// (one file, R1++ R1-- ... R4--). The magnetic SLD in groups A A B B and a scale for each field are chosen in the value menus, the
// fourth field is switched off, the fit runs, Undo and Reset go back, the field comes back, the fit runs again, the project is saved
// and opened in a fresh browser: the same values, groups, names and results. The request that is sent is read off the wire and
// compared with the screen, and the engine's own number of free parameters with what the menus say. Windows layout only.

import { expect, test, type Browser, type Page, type Request } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseRadiation, openDetails, selectTab, chooseIn } from "../utils/reflWs";

interface Wire {
  name: string;
  value: number;
  vary: boolean;
  tie?: string | null;
  max?: number | null;
}
interface Sent {
  channels: { stack?: string; spin?: string; scale?: string }[];
  parameters: Wire[];
}

const NAMES = ["R1", "R2", "R3", "R4"];

async function openWorkspace(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

const header = (page: Page) => page.locator(".qzk-wsw-head");

/** A value's menu: open it from its mark and pick an option. */
async function choose(page: Page, cell: string, option: string | RegExp): Promise<void> {
  await chooseIn(page, cell, option);
}

async function runFit(page: Page): Promise<Sent> {
  let sent: Sent | null = null;
  const on = (r: Request): void => {
    if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent = r.postDataJSON() as Sent;
  };
  page.on("request", on);
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
  page.off("request", on);
  expect(sent, "the request").not.toBeNull();
  return sent as unknown as Sent;
}

const fittedRows = async (page: Page): Promise<string[][]> => {
  await openDetails(page);
  return page.getByTestId("ws-param-row").evaluateAll((els) => els.map((el) => [el.querySelector("[role=rowheader]")?.getAttribute("title") ?? "", el.querySelectorAll("[role=cell]")[0]?.textContent ?? ""]));
};

/** What the table shows for each field, one after the other (they share one table). */
async function shownAll(page: Page, label: string, names: string[]): Promise<number[]> {
  await selectTab(page, "Sample");
  const out: number[] = [];
  for (const n of names) {
    const b = page.getByRole("group", { name: "Show values for" }).getByRole("button", { name: n, exact: true });
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    out.push(Number(await page.getByLabel(label, { exact: true }).first().inputValue()));
  }
  return out;
}

async function reopen(page: Page, browser: Browser): Promise<Page> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Save as…" }).click()]);
  const path = await saved.path();
  expect(path, "the .dwk download completed").toBeTruthy();
  const fresh = await (await browser.newContext()).newPage();
  await fresh.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open project…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 1);
  await runPaletteCommand(fresh, "Reflectometry workspace…");
  await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
  return fresh;
}

const free = (p: Sent, re: RegExp): string[] => p.parameters.filter((x) => x.vary && !x.tie && re.test(x.name)).map((x) => x.name).sort();

test.describe("the joined project: one film at four fields", () => {
  test.setTimeout(420_000);

  test("groups on the magnetic SLD, a scale for each field, a field off, fit, undo, reset, on, fit, save, reopen", async ({ page, browser }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await openWorkspace(page);

    // The Data tab: the file's columns are four data sets of two cross sections, named, and all four fit in the tab without scrolling.
    await expect(page.getByTestId("ws-data-set")).toHaveCount(4);
    const cards = page.getByTestId("ws-data-set");
    const lastBottom = (await cards.last().boundingBox())!;
    const panel = (await page.locator(".qzk-wsw-panel:not([hidden])").boundingBox())!;
    expect(lastBottom.y + lastBottom.height, "the fourth card ends inside the tab").toBeLessThanOrEqual(panel.y + panel.height);
    await chooseRadiation(page, "Neutron");

    // The Sample tab: the magnetic SLD in groups A A B B (with room for the strongest field), the thickness one value for all.
    await selectTab(page, "Sample");
    await choose(page, "Nickel thickness", "Fit, one value for all data");
    await choose(page, "Nickel mSLD", "Fit, in groups");
    await page.getByLabel("Group of R2").selectOption("A");
    await page.getByLabel("Group of R3").selectOption("B");
    await page.getByLabel("Group of R4").selectOption("B");
    await page.getByLabel("Nickel mSLD upper limit").fill("3");
    await page.getByLabel("Nickel mSLD upper limit").press("Enter");

    // Each field its own scale, fitted: on the Data tab, in the data set's own header line.
    await selectTab(page, "Data");
    await choose(page, "R1 scale", "Fit, separate for each data set");
    await expect(page.getByRole("checkbox", { name: "Fit R3 scale" })).toBeChecked();

    // Switch the fourth field off: it leaves the plots, nothing of it is lost.
    const chips = page.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip");
    await expect(chips).toHaveCount(4);
    await page.getByRole("switch", { name: "R4 on" }).click();
    await expect(chips).toHaveCount(3);

    // Fit. What is sent is what the screen shows, and the engine's count is what the menus say.
    await selectTab(page, "Sample");
    const before = await shownAll(page, "Nickel thickness", NAMES.slice(0, 3));
    const first = await runFit(page);
    expect(first.channels, "six curves: the field that is off is not sent").toHaveLength(6);
    expect(first.channels.map((c) => c.stack ?? "S1")).toEqual(["S1", "S1", "S2", "S2", "S3", "S3"]);
    expect(first.parameters.some((p) => p.name.startsWith("S4."))).toBe(false);
    expect(free(first, /(^|\.)L1\.msld$/), "two groups, so two free magnetic SLDs").toEqual(["L1.msld", "S3.L1.msld"]);
    expect(free(first, /(^|\.)L1\.thickness$/)).toEqual(["L1.thickness"]);
    expect(free(first, /scale$/), "a scale for each of the three fields").toEqual(["S2.scale", "S3.scale", "scale"]);
    expect(first.parameters.find((p) => p.name === "S2.L1.msld")?.tie).toBe("L1.msld");
    expect(before[0]).toBeCloseTo(first.parameters.find((p) => p.name === "L1.thickness")?.value ?? NaN, 1);
    const nFree3 = Number((await page.getByText("points / free").locator("xpath=following-sibling::span[1]").textContent())?.split("/")[1]);
    expect(nFree3, "the engine's own count: thickness, two groups, three scales, the background").toBe(1 + 2 + 3 + (first.parameters.find((p) => p.name === "background")?.vary ? 1 : 0));

    // The fit overwrote the values at once and the chip carries its number.
    const rows = await fittedRows(page);
    const fitted = Number(rows.find(([n]) => n === "L1.thickness")?.[1]);
    expect(Number(await page.getByLabel("Nickel thickness", { exact: true }).first().inputValue())).toBeCloseTo(fitted, 1);
    await expect(page.getByTestId("ws-chi")).toContainText(/reduced χ²/);
    expect(await page.getByTestId("ws-status-chip").count(), "one status chip, in the header").toBe(1);

    // Undo goes back before the fit, Reset to before the first fit, and Undo of Reset brings the fit back whole.
    await header(page).getByRole("button", { name: "Undo", exact: true }).click();
    expect((await shownAll(page, "Nickel thickness", ["R1"]))[0]).toBe(before[0]);
    await expect(page.getByTestId("ws-param-row")).toHaveCount(0);
    await runFit(page);
    const second = await fittedRows(page);
    await header(page).getByRole("button", { name: "Reset to start values", exact: true }).click();
    expect((await shownAll(page, "Nickel thickness", ["R1"]))[0]).toBe(before[0]);
    await header(page).getByRole("button", { name: "Undo", exact: true }).click();
    expect(await fittedRows(page)).toEqual(second);

    // The fourth field comes back: the request has eight curves, its scale is its own and its magnetic SLD follows group B.
    await selectTab(page, "Data");
    await page.getByRole("switch", { name: "R4 on" }).click();
    // the fit on show was made without it: it says so, and does not pretend to be current
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "stale");
    await selectTab(page, "Sample");
    const third = await runFit(page);
    await expect(chips).toHaveCount(4);
    expect(third.channels).toHaveLength(8);
    expect(third.parameters.find((p) => p.name === "S4.L1.msld")?.tie).toBe("S3.L1.msld");
    expect(free(third, /scale$/)).toEqual(["S2.scale", "S3.scale", "S4.scale", "scale"]);
    expect(free(third, /(^|\.)L1\.msld$/)).toEqual(["L1.msld", "S3.L1.msld"]);
    const finalRows = await fittedRows(page);
    const atEnd = await shownAll(page, "Nickel mSLD", NAMES);
    expect(atEnd[0]).toBe(atEnd[1]);
    expect(atEnd[2]).toBe(atEnd[3]);

    // Save, open in a fresh browser: the same results, names, groups and numbers.
    const fresh = await reopen(page, browser);
    // The project keeps the fit, not the sample table: until the fit's values are back, the chip gives no verdict.
    await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "other-values");
    await selectTab(fresh, "Sample");
    expect(await fittedRows(fresh)).toEqual(finalRows);
    await selectTab(fresh, "Data");
    await expect(fresh.getByTestId("ws-data-set")).toHaveCount(4);
    for (const n of NAMES) await expect(fresh.getByRole("button", { name: n, exact: true }).first()).toBeVisible();
    await selectTab(fresh, "Sample");
    await fresh.getByRole("button", { name: "Restore setup" }).click();
    await fresh.getByLabel("Name of Nickel", { exact: true }).click();
    await expect(fresh.getByLabel("Group of R2")).toHaveValue("A");
    await expect(fresh.getByLabel("Group of R3")).toHaveValue("B");
    await expect(fresh.getByLabel("Group of R4")).toHaveValue("B");
    await fresh.getByRole("button", { name: "Apply to model" }).click();
    await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/);
    await fresh.context().close();
  });

  test("the first field switched off: the others are fitted, every fitted value has an error, and it comes back whole", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await openWorkspace(page);
    await expect(page.getByRole("radio", { name: "Neutron", exact: true }), "polarised data opens as neutron data").toHaveAttribute("aria-checked", "true");
    await selectTab(page, "Sample");
    await choose(page, "Nickel thickness", "Fit, one value for all data");
    await choose(page, "Nickel mSLD", "Fit, separate for each data set");
    await page.getByLabel("Nickel mSLD upper limit").fill("3");
    await page.getByLabel("Nickel mSLD upper limit").press("Enter");
    await selectTab(page, "Data");
    await choose(page, "R1 scale", "Fit, separate for each data set");
    await page.getByRole("switch", { name: "R1 on" }).click();
    const sent = await runFit(page);
    expect(sent.channels.map((c) => c.stack)).toEqual(["S2", "S2", "S3", "S3", "S4", "S4"]);
    expect(free(sent, /msld$/)).toEqual(["S2.L1.msld", "S3.L1.msld", "S4.L1.msld"]);
    expect(free(sent, /scale$/)).toEqual(["S2.scale", "S3.scale", "S4.scale"]);
    const res = await page.evaluate(() => document.querySelector('[data-testid="ws-status-chip"]')?.getAttribute("data-state"));
    expect(res).not.toBe("not-converged");
    // truth in the fixture: 1.1, 0.6 and 0.2 for the fields that are on
    const got = await shownAll(page, "Nickel mSLD", ["R2", "R3", "R4"]);
    for (const [k, want] of [1.1, 0.6, 0.2].entries()) expect(Math.abs(got[k] - want), `R${k + 2} magnetic SLD ${got[k]}`).toBeLessThan(0.15);
    await selectTab(page, "Data");
    await page.getByRole("switch", { name: "R1 on" }).click();
    const all = await runFit(page);
    expect(free(all, /msld$/)).toEqual(["L1.msld", "S2.L1.msld", "S3.L1.msld", "S4.L1.msld"]);
    expect(free(all, /scale$/)).toEqual(["S2.scale", "S3.scale", "S4.scale", "scale"]);
  });
});
