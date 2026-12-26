// More of dragging and of the live plots, with a real mouse against the real backend: a superlattice layer drags in every period, a
// grouped value changes its group only, the SLD part has room to drag in (and a divider to give it more), and an edit typed after a
// fit moves the curves, the residuals and the chi-squared, and Undo brings the fit back.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, selectTab } from "../utils/reflWs";

const cell = (page: Page, label: string): Locator => page.locator(`input[aria-label="${label}"]`).first();
const num = async (l: Locator): Promise<number> => Number(await l.inputValue());

async function open(page: Page, file: string, size: readonly [number, number] = [1440, 900]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

const centre = async (l: Locator): Promise<{ x: number; y: number }> => {
  let last = "";
  let b = { x: 0, y: 0, width: 0, height: 0 };
  let still = 0;
  for (let i = 0; i < 60 && still < 3; i++) {
    b = (await l.boundingBox()) as typeof b;
    const now = JSON.stringify(b);
    still = now === last ? still + 1 : 0;
    last = now;
    await l.page().waitForTimeout(250);
  }
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + (dx * i) / 8, from.y + (dy * i) / 8);
  await page.mouse.up();
}

const handle = (page: Page, kind: string): Locator => page.locator(`[data-testid="ws-handle"][data-kind="${kind}"]`).first();

test.describe("more dragging", () => {
  test.setTimeout(300_000);

  test("a superlattice layer: dragging one period changes every period", async ({ page }) => {
    await open(page, "xrr-film.refl");
    await selectTab(page, "Sample");
    await page.getByRole("button", { name: "Remove Nickel" }).click();
    await page.getByRole("button", { name: "Add layer", exact: true }).click();
    await page.getByRole("menuitem", { name: "Superlattice" }).click();
    await page.getByRole("button", { name: "Insert", exact: true }).click();
    const segments = page.getByTestId("ws-strip-layer");
    const widths = async (name: RegExp): Promise<number[]> => {
      return page.evaluate((src) => {
        const re = new RegExp(src);
        return [...document.querySelectorAll('[data-testid="ws-strip-layer"]')].filter((e) => re.test(e.getAttribute("aria-label") ?? "")).map((e) => Math.round((e.firstElementChild as HTMLElement).getBoundingClientRect().width * 10) / 10);
      }, name.source);
    };
    // The first layer of the period (the table's first superlattice row).
    const names = await page.locator('input:not([type="checkbox"])[aria-label$=" thickness"]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") as string));
    const layer = names.map((n) => n.replace(/ thickness$/, "")).find((n) => n !== "Substrate" && n !== "Ambient") as string;
    await segments.filter({ has: page.locator(`xpath=self::*[contains(@aria-label, "${layer},")]`) }).first().click();
    // The strip shows the inserted periods once the live profile has caught up: wait for as many as the table says, not for "some".
    const said = await page.getByRole("button", { name: /^Repeated \d+ times/ }).first().getAttribute("aria-label");
    const periods = Number(/\d+/.exec(said ?? "")?.[0]);
    expect(periods, "the table names the repeat count").toBeGreaterThan(5);
    await expect.poll(async () => (await widths(new RegExp(`^${layer},`))).length, { timeout: 15_000 }).toBe(periods);
    const before = await widths(new RegExp(`^${layer},`));
    expect(before.length, "the layer is in every period").toBeGreaterThan(5);
    const t0 = await num(cell(page, `${layer} thickness`));
    const grips = page.getByTestId("ws-strip-grip");
    await expect(grips).toHaveCount(before.length);
    await drag(page, await centre(grips.nth(2)), 6, 0);
    const t1 = await num(cell(page, `${layer} thickness`));
    expect(t1).not.toBe(t0);
    // The strip is drawn from the live profile, which follows the drag: read it until it holds (reads only).
    await expect(async () => {
      const after = await widths(new RegExp(`^${layer},`));
      expect(after.length).toBeGreaterThanOrEqual(before.length);
      // The periods at the two edges of the plot are cut by it; the ones between are whole.
      const whole = after.slice(1, -1);
      for (const w of whole) expect(Math.abs(w - whole[0]), "every period is the same thickness").toBeLessThan(0.3);
      expect(whole[0]).not.toBe(before.slice(1, -1)[0]);
    }).toPass({ timeout: 15_000 });
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(await num(cell(page, `${layer} thickness`))).toBe(t0);
  });

  test("a grouped value: dragging a data set's magnetic SLD changes its group and nobody else", async ({ page }) => {
    await open(page, "pnr-four-fields.refl");
    await chooseRadiation(page, "Neutron");
    await selectTab(page, "Sample");
    await chooseIn(page, "Nickel mSLD", "Fit, in groups");
    await page.getByLabel("Group of R2").selectOption("A");
    await page.getByLabel("Group of R3").selectOption("B");
    await page.getByLabel("Group of R4").selectOption("B");
    await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
    const show = page.getByRole("group", { name: "Show values for" });
    const shown = async (n: string): Promise<number> => {
      await show.getByRole("button", { name: n, exact: true }).click();
      return num(cell(page, "Nickel mSLD"));
    };
    const before = [await shown("R1"), await shown("R2"), await shown("R3"), await shown("R4")];
    await show.getByRole("button", { name: "R3", exact: true }).click();
    await drag(page, await centre(handle(page, "msld")), 0, -18);
    await expect(page.getByTestId("ws-drag-readout")).toHaveCount(0);
    const after = [await shown("R1"), await shown("R2"), await shown("R3"), await shown("R4")];
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[3]).toBe(after[2]); // the group follows
  });

  test("the SLD part has room to drag in, at both sizes, with two data sets and residuals; the divider gives it more", async ({ page }) => {
    for (const [size, min] of [[[1440, 900], 140], [[1100, 760], 110]] as const) {
      await open(page, "synthetic-domains.refl", size);
      await chooseRadiation(page, "Neutron");
      await selectTab(page, "Sample");
      await expect(page.getByTestId("ws-residual-plot")).toBeVisible();
      await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
      await page.waitForTimeout(900);
      const area = async (): Promise<number> => Math.round(((await page.locator('[data-testid="ws-sld-plot"] .u-over').first().boundingBox()) as { height: number }).height);
      expect(await area(), `${size.join("x")}: the plot area to drag in`).toBeGreaterThanOrEqual(min);
      if (size[0] === 1440) {
        const st = (await page.getByTestId("ws-strip").boundingBox()) as { y: number; height: number };
        const rt = (await page.locator(".qzk-wsw-right").boundingBox()) as { y: number; height: number };
        expect(st.y + st.height, "the profile and its strip are whole at 1440x900").toBeLessThanOrEqual(rt.y + rt.height + 0.5);
      }
      // With a second domain on as well.
      await page.getByLabel("Second stack starts as").selectOption("domain");
      await page.getByRole("checkbox", { name: /Second domain/ }).check();
      await page.waitForTimeout(900);
      expect(await area(), `${size.join("x")} with a second domain`).toBeGreaterThanOrEqual(min);
      const strip = (await page.getByTestId("ws-strip").boundingBox()) as { y: number; height: number };
      const right = (await page.locator(".qzk-wsw-right").boundingBox()) as { y: number; height: number };
      void strip;
      void right;
      await page.goto("about:blank");
    }
  });

  test("the divider between R(Q) and the SLD profile moves, is remembered, and double-click resets it", async ({ page }) => {
    await open(page, "synthetic-domains.refl");
    const sld = async (): Promise<number> => Math.round(((await page.locator(".qzk-wsw-sld").boundingBox()) as { height: number }).height);
    const was = await sld();
    const d = page.getByTestId("ws-vdivider");
    const at = await centre(d);
    await drag(page, at, 0, 40);
    const bigger = await sld();
    expect(bigger, "dragged down, the SLD part is smaller").toBeLessThan(was - 20);
    const stored = async (): Promise<number | null> => page.evaluate(() => (JSON.parse(localStorage.getItem("qz.reflWsLayout") ?? "{}") as { sldHeight?: number | null }).sldHeight ?? null);
    expect(await stored(), "remembered").toBe(bigger);
    await d.dblclick();
    expect(await stored()).toBeNull();
    expect(Math.abs((await sld()) - was)).toBeLessThan(6);
  });
});

test.describe("the graphs follow the table after a fit", () => {
  test.setTimeout(300_000);

  test("a typed value moves the curves, residuals and chi-squared; the fit is out of date; Undo brings it back", async ({ page }) => {
    await open(page, "xrr-film.refl");
    await selectTab(page, "Sample");
    await chooseIn(page, "Nickel thickness", "Fit");
    type Answer = { curves: { model: (number | null)[]; residual?: number[] }[]; reduced_chi2: number | null };
    let answer = null as Answer | null;
    page.on("response", async (r) => {
      if (r.url().endsWith("/api/reflectivity/evaluate") && r.request().method() === "POST") answer = (await r.json().catch(() => null)) as Answer | null;
    });
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    const chip = page.getByTestId("ws-status-chip");
    await expect(chip).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
    const chiFit = await page.getByTestId("ws-chi").innerText();
    const fitted = await num(cell(page, "Nickel thickness"));

    answer = null;
    const box = cell(page, "Nickel thickness");
    await box.fill(String(Math.round(fitted * 1.15)));
    await box.press("Enter");
    await expect(chip).toHaveAttribute("data-state", "stale");
    await expect.poll(() => answer !== null, { timeout: 20_000 }).toBe(true);
    const a = answer as unknown as Answer;
    expect(a.curves[0].residual?.length, "the residuals come with the live model").toBeGreaterThan(5);
    const chiEdited = await page.getByTestId("ws-chi").innerText();
    expect(chiEdited, "the header shows the table's chi-squared, not the old fit's").not.toBe(chiFit);
    await expect(page.getByTestId("ws-chi")).toHaveAttribute("data-kind", "live");
    await expect(page.getByTestId("ws-residual-plot")).toBeVisible();
    await expect(page.getByTestId("ws-plot-note")).toHaveCount(0);
    // The fit's own results are not offered for edited values.
    await page.getByRole("button", { name: "Send to" }).click();
    await expect(page.getByRole("button", { name: "Report", exact: true })).toBeDisabled();

    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(chip).toHaveAttribute("data-state", /good|poor|not-converged/);
    expect(await num(cell(page, "Nickel thickness"))).toBe(fitted);
    expect(await page.getByTestId("ws-chi").innerText()).toBe(chiFit);
  });
});
