// What happens to a curve after the Detector map window: it fits to the film the
// simulated map was made from (in counts per second and against a direct beam),
// Combine scans reads it back unchanged and joins two maps, the window works in a
// desktop window of its own, and "Open in" replaces the result. The maps are
// synthetic (tools/make_refl_map_fixtures.py; film in tests/_refl_map_sim.py:
// 350 A, SLD 38e-6, roughness 6 A, direct beam 3e6 counts/s, beam 0.1 mm on a
// 10 mm sample).

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { fitValue, openDetails, runCaptured, sampleTabFirst } from "../utils/reflWs";

type Ds = { id: string; name: string; data: { time: number[]; labels: string[]; values: number[][]; metadata: Record<string, unknown> } };
type Store = { __qz: { useApp: { getState: () => { datasets: Ds[] }; setState: (s: object) => void } } };

const WINDOW = "Detector map to reflectivity";
const TRUE = { thickness: 350, sld: 38e-6, roughness: 6 };

const curves = (page: Page): Promise<Ds[]> => page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().datasets.filter((d) => !d.name.endsWith(".xrdml")).map((d) => ({ id: d.id, name: d.name, data: d.data })));

async function drop(page: Page, name: string, n: number): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(`refl-map/${name}.xrdml`), "application/xml");
  await waitForDatasetCount(page, n);
}

/** The window on the active map, with the footprint of the simulated instrument and the found offset applied. */
async function openWindow(page: Page): Promise<Locator> {
  await runPaletteCommand(page, `${WINDOW}…`);
  const win = page.getByRole("dialog", { name: WINDOW });
  await expect(win.getByTestId("refl-map-verdict")).toBeVisible({ timeout: 30_000 });
  return win;
}

async function instrument(ui: Page | Locator): Promise<void> {
  await ui.getByRole("checkbox", { name: "Footprint" }).check();
  await ui.getByRole("textbox", { name: "Beam", exact: true }).fill("0.1");
  await ui.getByRole("textbox", { name: "Sample", exact: true }).fill("10");
  await ui.getByRole("checkbox", { name: "Apply" }).check();
}

const saveButton = (ui: Page | Locator, name = "Save curve"): Locator => ui.getByRole("button", { name, exact: true });

async function setNumber(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

for (const mode of ["counts per second", "direct beam"] as const) {
  test(`a saved curve (${mode}) fits to the film the map was made from`, async ({ page }) => {
    test.setTimeout(240_000);
    await sampleTabFirst(page);
    await gotoApp(page);
    await drop(page, "map_good", 1);
    const win = await openWindow(page);
    await instrument(win);
    if (mode === "direct beam") await win.getByRole("textbox", { name: "Direct beam", exact: true }).fill("3000000");
    await expect(saveButton(win, "Save and open in Reflectometry")).toBeEnabled({ timeout: 30_000 });
    await saveButton(win, "Save and open in Reflectometry").click();
    await expect(page.getByTestId("ws-r-plot")).toBeVisible({ timeout: 30_000 });
    const [saved] = await curves(page);
    const level = saved.data.metadata["intensity"] as number | undefined;
    if (mode === "direct beam") expect(level).toBeUndefined();
    else expect(level! / 3e6).toBeGreaterThan(0.9);

    // The simulated film and substrate absorb; the default Nickel on Silicon does not say so.
    await page.getByRole("button", { name: "Columns", exact: true }).click();
    await page.getByRole("group", { name: "Columns" }).getByRole("checkbox", { name: /Absorption/ }).check();
    await setNumber(page, "Nickel iSLD", "1");
    await setNumber(page, "Silicon iSLD", "0.45");
    // A start well away from the film.
    await setNumber(page, "Nickel thickness", "320");
    await setNumber(page, "Nickel SLD", "45");
    await setNumber(page, "Nickel roughness", "10");
    for (const v of ["Nickel thickness", "Nickel SLD", "Nickel roughness"]) await fitValue(page, v);
    let sent: { channels?: { q: number[]; r: number[]; dr?: number[]; dq?: number[] }[] } = {};
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent = r.postDataJSON();
    });
    const fit = await runCaptured(page);
    const p = (name: string): number => fit.values.get(name)!.value;
    const scale = fit.request.find((x) => x.name === "scale")!;
    console.log(`FIT ${mode}: thickness ${p("L1.thickness").toFixed(1)}, SLD ${(p("L1.sld") * 1e6).toFixed(2)}, roughness ${p("L1.roughness").toFixed(2)}, chi2 ${fit.reduced.toFixed(2)}, scale ${scale.value}`);

    // The errors and the resolution are the saved columns, and the offset is not applied again.
    const channel = sent.channels![0];
    expect(channel.r).toEqual(saved.data.values.map((v) => v[0]));
    expect(channel.dr).toEqual(saved.data.values.map((v) => v[1]));
    expect(channel.dq).toEqual(saved.data.values.map((v) => v[2]));
    expect(channel.q).toEqual(saved.data.time);
    expect(fit.request.find((x) => x.name === "theta_offset")?.value ?? 0).toBe(0);
    // The scale needs no typing.
    expect(scale.value).toBe(mode === "direct beam" ? 1 : level);
    expect(scale.vary).toBe(mode !== "direct beam");
    expect(fit.values.get("scale")?.stderr == null).toBe(mode === "direct beam");

    // The offset the map removed is free again within its error, so the SLD error carries it.
    const offset = fit.request.find((x) => x.name === "theta_offset")!;
    expect(offset.vary).toBe(true);
    const sld = fit.values.get("L1.sld")!;
    console.log(`FIT ${mode}: angle offset ${p("theta_offset").toFixed(5)}, SLD error ${(sld.stderr! * 1e6).toFixed(3)}`);
    expect(Math.abs(sld.value - TRUE.sld)).toBeLessThan(2 * sld.stderr!);

    expect(Math.abs(p("L1.thickness") / TRUE.thickness - 1)).toBeLessThan(0.01);
    expect(Math.abs(p("L1.sld") / TRUE.sld - 1)).toBeLessThan(0.02);
    expect(Math.abs(p("L1.roughness") - TRUE.roughness)).toBeLessThan(1);
    await openDetails(page);
    await page.screenshot({ path: test.info().outputPath("fit.png") });
  });
}

test("Combine scans reads a saved curve back unchanged, and joins two maps", async ({ page }) => {
  test.setTimeout(180_000);
  await gotoApp(page);
  await drop(page, "map_good", 1);
  let win = await openWindow(page);
  await instrument(win);
  await expect(saveButton(win, "Save and open in Combine scans")).toBeEnabled({ timeout: 30_000 });
  await saveButton(win, "Save and open in Combine scans").click();
  const save = page.getByRole("button", { name: "Save as new data" });
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await save.click();
  await expect.poll(async () => (await curves(page)).length).toBe(2);
  const [saved, out] = await curves(page);
  const column = (d: Ds, name: RegExp): number[] => d.data.values.map((v) => v[d.data.labels.findIndex((l) => name.test(l))]);
  console.log("COMBINED columns", out.data.labels.join(" | "));
  // The saved values, to rounding: the engine averages each point with itself.
  for (const [a, b] of [[/^R$/, /^R$/], [/^R error$/, /^dR$/], [/^dQ$/, /^dQ$/]] as const) {
    const [got, want] = [column(out, a), column(saved, b)];
    expect(got).toHaveLength(want.length);
    expect(Math.max(...got.map((v, k) => Math.abs(v / want[k] - 1)))).toBeLessThan(1e-12);
  }
  // A second map over higher, overlapping angles.
  await page.getByRole("dialog", { name: "Combine scans" }).getByRole("button", { name: /^Close/ }).first().click();
  await drop(page, "map_high", 4);
  await page.locator(".qzk-library").getByText("map_high.xrdml").first().click();
  win = await openWindow(page);
  await win.getByRole("combobox", { name: "Map" }).selectOption({ label: "map_high.xrdml" });
  await instrument(win);
  await expect(saveButton(win)).toBeEnabled({ timeout: 30_000 });
  await saveButton(win).click();
  await expect.poll(async () => (await curves(page)).length).toBe(3); // saved, combined, the second map's curve
  const high = (await curves(page)).at(-1)!;
  await page.evaluate((ids) => (window as unknown as Store).__qz.useApp.setState({ selectedIds: ids }), [saved.id, high.id]);
  await runPaletteCommand(page, "Combine scans…");
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath("joined.png") });
  await save.click();
  await expect.poll(async () => (await curves(page)).length).toBe(4);
  const joined = (await curves(page)).at(-1)!;
  const q = joined.data.time;
  expect(q[0]).toBeCloseTo(saved.data.time[0], 6);
  expect(q.at(-1)!).toBeCloseTo(high.data.time.at(-1)!, 6);
  expect(q.every((v, i) => i === 0 || v > q[i - 1])).toBe(true);
  expect(column(joined, /^R error$/).every((v) => v > 0)).toBe(true);
  expect(column(joined, /^dQ$/).every((v) => v > 0)).toBe(true);
});

test("in a window of its own, at 150 % scaling: drag an edge there and save", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ deviceScaleFactor: 1.5, viewport: { width: 1440, height: 900 }, baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await gotoApp(page);
  await drop(page, "map_good", 1);
  const win = await openWindow(page);
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  const view = popup.getByTestId("refl-map-view");
  await expect(view).toBeVisible();
  const sharp = await view.locator("canvas").evaluate((c) => (c as HTMLCanvasElement).width / c.getBoundingClientRect().width);
  expect(sharp).toBeCloseTo(1.5, 1);
  const edge = view.locator('[data-edge="half"]').last();
  const box = (await edge.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const before = Number((await view.getAttribute("data-x1"))!) - Number((await view.getAttribute("data-x0"))!);
  const plot = (await view.getAttribute("data-plot"))!.split(",").map(Number);
  await popup.mouse.move(x, y);
  await popup.mouse.down();
  await popup.mouse.move(x + 30, y, { steps: 6 });
  await popup.mouse.up();
  const band = Number(await popup.getByRole("textbox", { name: "Band ±" }).inputValue());
  // 30 px at this view's degrees per pixel, from where the edge stood.
  expect(band).toBeCloseTo(0.053 + (30 * before) / plot[2], 2);
  await expect(saveButton(popup)).toBeEnabled({ timeout: 30_000 });
  await popup.screenshot({ path: test.info().outputPath("popped.png") });
  await saveButton(popup).click();
  await expect.poll(async () => (await curves(page)).length).toBe(1);
  const [saved] = await curves(page);
  expect((saved.data.metadata["refl_map"] as { form: { band: string } }).form.band).toBe(String(band));
  await context.close();
});

test("Open in replaces the result; the narrow window scrolls to its last setting", async ({ page }) => {
  test.setTimeout(180_000);
  await gotoApp(page);
  await drop(page, "map_good", 1);
  let win = await openWindow(page);
  await expect(saveButton(win)).toBeEnabled({ timeout: 30_000 });
  await saveButton(win).click();
  await expect.poll(async () => (await curves(page)).length).toBe(1);
  const [first] = await curves(page);
  await win.getByRole("button", { name: "Close", exact: false }).first().click();

  await page.locator(".qzk-library").getByText(WINDOW, { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: `Open in ${WINDOW}` }).click();
  win = page.getByRole("dialog", { name: WINDOW });
  await win.getByRole("textbox", { name: "Band ±" }).fill("0.08");
  await expect(win.getByTestId("refl-map-numbers")).toContainText("Band ±0.080°");
  await expect(saveButton(win)).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath("replace.png") });
  await saveButton(win).click();
  await expect.poll(async () => ((await curves(page))[0].data.metadata["refl_map"] as { form: { band: string } }).form.band).toBe("0.08");
  const after = await curves(page);
  expect(after.map((d) => d.id)).toEqual([first.id]);
  expect(after[0].data.values).not.toEqual(first.data.values);

  await page.setViewportSize({ width: 800, height: 700 });
  await win.getByRole("button", { name: /^More/ }).click();
  const lastSetting = win.getByRole("checkbox", { name: "Mask direct beam" });
  await lastSetting.scrollIntoViewIfNeeded();
  await expect(lastSetting).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("scrolled.png") });
});
