// Combine scans, end to end against the real backend: scans taken at different
// count times and a background scan become ONE worksheet with error bars; the
// worksheet is fitted in Reflectometry and gives the film the data came from;
// a plain scan plus a background; a polarised file joined per cross section;
// a changed source makes the same settings a new result. The XRDML files are
// synthetic (tools/make_combine_xrr_fixtures.py, from fixtures/xrr-film.refl).

import fs from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { chooseFiles } from "../utils/fileChooser";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { fitValue, openDetails, runCaptured, sampleTabFirst } from "../utils/reflWs";

type Store = {
  __qz: {
    useApp: {
      getState: () => { datasets: { id: string; name: string; errorRoles?: unknown[]; data: { time: number[]; labels: string[]; values: number[][] } }[]; analysisResults: { producer: { id: string }; sources: unknown[]; settingsRef?: unknown }[] };
      setState: (s: object) => void;
    };
  };
};

const xrr = (f: string): string => fixturePath(`combine-xrr/${f}.xrdml`);

async function dropAll(page: Page, paths: string[], mime: string): Promise<void> {
  for (const [i, p] of paths.entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), p, mime);
    await waitForDatasetCount(page, i + 1);
  }
}

async function selectAll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const s = (window as unknown as Store).__qz.useApp;
    s.setState({ selectedIds: s.getState().datasets.map((d) => d.id) });
  });
}

const last = (page: Page) => page.evaluate(() => {
  const d = (window as unknown as Store).__qz.useApp.getState().datasets.at(-1)!;
  return { name: d.name, labels: d.data.labels, time: d.data.time, values: d.data.values, roles: d.errorRoles?.length ?? 0 };
});

test("the joined XRR curve fits to the same film as the file it was made from", async ({ page }) => {
  test.setTimeout(240_000);
  await sampleTabFirst(page);
  await gotoApp(page);
  await dropAll(page, ["xrr_low", "xrr_mid", "xrr_high", "bg_all"].map(xrr), "application/xml");
  await selectAll(page);
  await runPaletteCommand(page, "Combine scans…");
  await page.getByRole("combobox", { name: "Use bg_all.xrdml as" }).selectOption("background");
  for (const n of ["xrr_low", "xrr_mid", "xrr_high"]) await page.getByRole("combobox", { name: `Background of ${n}.xrdml` }).selectOption({ label: "bg_all.xrdml" });
  await page.getByLabel("Direct beam", { exact: true }).fill("2000000"); // the direct beam of the synthetic scans
  await expect(page.getByRole("button", { name: "Save as new data" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Send to Reflectometry" }).click();
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  const out = await last(page);
  expect(out.labels.slice(0, 2)).toEqual(["Intensity", "Intensity error"]);
  expect(out.roles).toBe(1);
  expect(out.values.every((r) => r[1] > 0)).toBe(true); // an error on every point, none zero
  await fitValue(page, "Nickel thickness");
  const joined = await runCaptured(page);
  await openDetails(page);
  const t = joined.values.get("L1.thickness")!;
  expect(t.stderr).not.toBeNull();

  // The file the scans were made from, fitted the same way.
  const ref = await page.context().newPage();
  await sampleTabFirst(ref);
  await gotoApp(ref);
  await dropFileOnto(ref, ref.locator(".qzk-library"), fixturePath("xrr-film.refl"), "text/plain");
  await waitForDatasetCount(ref, 1);
  await runPaletteCommand(ref, "Reflectometry workspace…");
  await fitValue(ref, "Nickel thickness");
  const orig = (await runCaptured(ref)).values.get("L1.thickness")!;
  const tol = 3 * Math.hypot(t.stderr as number, orig.stderr ?? 0) + 1;
  expect(Math.abs(t.value - orig.value), `joined ${t.value} ± ${t.stderr}, file ${orig.value} ± ${orig.stderr}`).toBeLessThanOrEqual(tol);
});

test("one scan and a background: plain background subtraction", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoApp(page);
  await dropAll(page, [xrr("xrr_mid"), xrr("bg_all")], "application/xml");
  await selectAll(page);
  await runPaletteCommand(page, "Combine scans…");
  await page.getByRole("combobox", { name: "Use bg_all.xrdml as" }).selectOption("background");
  await page.getByRole("combobox", { name: "Background of xrr_mid.xrdml" }).selectOption({ label: "bg_all.xrdml" });
  await page.getByRole("button", { name: "Save as new data" }).click();
  await waitForDatasetCount(page, 3);
  const out = await last(page);
  expect(out.name).toContain("combined (1 scan)");
  expect(out.time.length).toBeGreaterThan(20);
});

test("a polarised file is joined per cross section, never mixed", async ({ page }, info) => {
  test.setTimeout(90_000);
  const dir = info.outputPath();
  fs.mkdirSync(dir, { recursive: true });
  const mk = (name: string, lo: number, hi: number, t: number): string => {
    const rows = ["Q,++,--"];
    for (let q = lo; q <= hi + 1e-9; q += 0.01) rows.push(`${q.toFixed(3)},${Math.round(t * 1000 * Math.exp(-8 * q))},${Math.round(t * 500 * Math.exp(-8 * q))}`);
    const p = `${dir}/${name}`;
    fs.writeFileSync(p, rows.join("\n"));
    return p;
  };
  await gotoApp(page);
  await dropAll(page, [mk("pol_low.csv", 0.02, 0.3, 2), mk("pol_high.csv", 0.2, 0.5, 10)], "text/csv");
  await selectAll(page);
  await runPaletteCommand(page, "Combine scans…");
  await page.getByRole("textbox", { name: "Count time of pol_low.csv" }).fill("2");
  await page.getByRole("textbox", { name: "Count time of pol_high.csv" }).fill("10");
  const win = page.getByRole("dialog", { name: "Combine scans" });
  await expect(win.getByLabel("++", { exact: true })).toBeChecked();
  await expect(win.getByLabel("--", { exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "Save as new data" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Save as new data" }).click();
  await waitForDatasetCount(page, 3);
  const out = await last(page);
  expect(out.labels).toEqual(["++", "++ error", "--", "-- error"]);
  expect(out.roles).toBe(2);
  const i = out.time.findIndex((q) => Math.abs(q - 0.25) < 1e-6);
  expect(out.values[i][0] / out.values[i][2], "++ over -- stays 2").toBeGreaterThan(1.8);
  expect(out.values[i][0] / out.values[i][2]).toBeLessThan(2.2);
});

test("footprint is not applied until the geometry is typed; the same inputs find the result already added", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoApp(page);
  await dropAll(page, ["xrr_low", "xrr_mid", "bg_all"].map(xrr), "application/xml");
  await selectAll(page);
  await runPaletteCommand(page, "Combine scans…");
  await page.getByRole("combobox", { name: "Use bg_all.xrdml as" }).selectOption("background");
  await page.getByRole("checkbox", { name: "Footprint" }).check();
  await expect(page.getByLabel("Beam width (mm)")).toHaveValue("");
  await expect(page.getByLabel("Sample length (mm)")).toHaveValue("");
  await expect(page.getByText(/Not applied yet/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as new data" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Save as new data" }).click();
  await waitForDatasetCount(page, 4);
  const results = () => page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().analysisResults.filter((r) => r.producer.id === "transform-combine").length);
  expect(await results()).toBe(1);
  // The same inputs and settings find the result already added.
  await page.getByRole("button", { name: "Save as new data" }).click();
  await expect.poll(results).toBe(1);
});

type Cur = { id: string; name: string; v: number[]; stale: boolean };
const output = (page: Page): Promise<Cur> => page.evaluate(() => {
  const st = (window as unknown as Store).__qz.useApp.getState() as unknown as { datasets: { id: string; name: string; data: { values: number[][] } }[]; staleDatasets: string[] };
  const d = st.datasets.find((x) => /combined/.test(x.name))!;
  return { id: d.id, name: d.name, v: d.data.values.map((r) => r[0]), stale: st.staleDatasets.includes(d.id) };
});
/** A source scan changes (its counts scaled), and the app's own Recalculate runs. */
const changeSourceAndRecalc = (page: Page, factor: number): Promise<void> => page.evaluate(async (f) => {
  const s = (window as unknown as Store).__qz.useApp;
  const app = s.getState() as unknown as { touchDataset: (id: string) => void; recalcNow: () => Promise<void> };
  const d = s.getState().datasets.find((x) => x.name === "xrr_low.xrdml")!;
  s.setState({ datasets: s.getState().datasets.map((x) => (x.id === d.id ? { ...x, data: { ...x.data, values: x.data.values.map((r) => [r[0] * f]) } } : x)) });
  app.touchDataset(d.id);
  await app.recalcNow();
}, factor);

test("Recalculate gives the new joined curve in the same worksheet, also after save and reopen", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await gotoApp(page);
  await dropAll(page, ["xrr_low", "xrr_mid", "bg_all"].map(xrr), "application/xml");
  await selectAll(page);
  await runPaletteCommand(page, "Combine scans…");
  await page.getByRole("combobox", { name: "Use bg_all.xrdml as" }).selectOption("background");
  for (const n of ["xrr_low", "xrr_mid"]) await page.getByRole("combobox", { name: `Background of ${n}.xrdml` }).selectOption({ label: "bg_all.xrdml" });
  await expect(page.getByRole("button", { name: "Save as new data" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Save as new data" }).click();
  await waitForDatasetCount(page, 4);
  const first = await output(page);

  await changeSourceAndRecalc(page, 1.5);
  const second = await output(page);
  expect(second.id, "in place: the same worksheet").toBe(first.id);
  expect(second.name).toBe(first.name);
  expect(second.stale).toBe(false);
  expect(second.v.length).toBe(first.v.length);
  expect(second.v[0] / first.v[0], "the first points follow the scan that changed").toBeGreaterThan(1.3);
  await expect(page.locator("[data-ds-id]")).toHaveCount(4);

  // Save the workspace, open it in a fresh page: the recipe survived, Recalculate works there too.
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const path = await saved.path();
  const fresh = await (await browser.newContext()).newPage();
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 4);
  const reopened = await output(fresh);
  expect(reopened.v).toEqual(second.v);
  await changeSourceAndRecalc(fresh, 0.5);
  const third = await output(fresh);
  expect(third.id).toBe(reopened.id);
  expect(third.v[0] / reopened.v[0], "the reopened worksheet recalculated").toBeLessThan(0.7);
});
