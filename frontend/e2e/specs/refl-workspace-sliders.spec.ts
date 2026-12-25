// The selected layer opens into slider lines. Real mouse and keyboard against the real backend: the slider's ends are the limits the fit
// uses (grey placeholders until one is typed), a typed limit is honoured by a real fit and named when the fit stops at it, sliding is
// one Undo step and Escape cancels, a grouped value moves its group only, and a limit the fit chose can be widened in one click.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, selectTab } from "../utils/reflWs";

const cell = (page: Page, label: string): Locator => page.locator(`input[aria-label="${label}"]`).first();
const num = async (l: Locator): Promise<number> => Number(await l.inputValue());

async function open(page: Page, file: string, size: readonly [number, number] = [1440, 900], only?: string): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await selectTab(page, "Sample");
  await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
  // The lines are for the values the fit moves: tick every value of the layer.
  for (const f of only ? [only] : ["thickness", "SLD", "roughness", "mSLD"]) {
    const box = page.getByRole("checkbox", { name: `Fit Nickel ${f}`, exact: true });
    if (await box.count()) await box.check();
  }
  await expect(page.getByTestId("ws-sliders")).toBeVisible();
}

const slider = (page: Page, name: string): Locator => page.locator(`input[type="range"][aria-label="${name} slider"]`);

async function thumbDrag(page: Page, s: Locator, fraction: number, escapeAt?: number): Promise<void> {
  const b = (await s.boundingBox()) as { x: number; y: number; width: number; height: number };
  const y = b.y + b.height / 2;
  const from = b.x + b.width * 0.5;
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(from + (b.width * (fraction - 0.5) * i) / 6, y);
    if (escapeAt === i) await page.keyboard.press("Escape");
  }
  await page.mouse.up();
}

test.describe("slider lines", () => {
  test.setTimeout(300_000);

  for (const size of [[1100, 760], [1440, 900]] as const) {
    test(`${size.join("x")}: a compact line per value, nothing clipped, the limits in grey`, async ({ page }) => {
      await open(page, "synthetic-domains.refl", size);
      const lines = page.locator(".qzk-wsl");
      await expect(lines).toHaveCount(4);
      const pane = (await page.locator(".qzk-wsw-left").boundingBox()) as { x: number; width: number };
      for (const b of await lines.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; right: number; height: number }))) {
        expect(b.height, "about 26 px a value").toBeLessThanOrEqual(28);
        expect(b.right, "inside the pane").toBeLessThanOrEqual(pane.x + pane.width + 0.5);
      }
      // No limit was typed: the boxes are empty and grey, the slider runs between the limits the fit will use.
      await expect(page.getByLabel("Nickel thickness lower limit")).toHaveAttribute("placeholder", "100");
      await expect(page.getByLabel("Nickel thickness upper limit")).toHaveAttribute("placeholder", "300");
      await expect(page.getByLabel("Nickel thickness lower limit")).toHaveValue("");
      await expect(slider(page, "Nickel thickness")).toHaveAttribute("min", "100");
      await expect(slider(page, "Nickel thickness")).toHaveAttribute("max", "300");
      // Nothing clipped inside a line: every child fits the line's box.
      const clipped = await page.evaluate(() => [...document.querySelectorAll(".qzk-wsl")].flatMap((l) => [...l.children].filter((c) => c.scrollWidth > c.clientWidth + 1 && !(c as HTMLElement).className.includes("qzk-wsl-note")).map((c) => (c as HTMLElement).className)));
      expect(clipped).toEqual([]);
    });
  }

  test("a real mouse moves a value, one Undo step; Escape takes it back; keys move it; no limit is stored by sliding", async ({ page }) => {
    await page.clock.install();
    await open(page, "synthetic-domains.refl");
    const s = slider(page, "Nickel thickness");
    const was = await num(cell(page, "Nickel thickness"));
    await thumbDrag(page, s, 0.8);
    const moved = await num(cell(page, "Nickel thickness"));
    expect(moved).toBeGreaterThan(was + 20);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(await num(cell(page, "Nickel thickness")), "one step back").toBe(was);
    // Escape in the middle of the gesture.
    await thumbDrag(page, s, 0.2, 3);
    expect(await num(cell(page, "Nickel thickness")), "Escape put it back").toBe(was);
    await expect(page.getByRole("checkbox", { name: "Fit Nickel thickness" })).toBeChecked(); // still ticked
    // Keyboard.
    await s.focus();
    // Presses close together are one step (a 600 ms timer in the app): hold the page's clock so a busy machine cannot part them.
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.press("ArrowRight");
    await page.clock.runFor(200);
    await page.keyboard.press("ArrowRight");
    await page.clock.runFor(200);
    await page.keyboard.press("Shift+ArrowRight");
    await page.clock.resume();
    expect(await num(cell(page, "Nickel thickness"))).toBeGreaterThan(was + 2);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(await num(cell(page, "Nickel thickness")), "the keys were one step").toBe(was);
    // Sliding typed no limit.
    await expect(page.getByLabel("Nickel thickness lower limit")).toHaveValue("");
    await expect(page.getByLabel("Nickel thickness upper limit")).toHaveValue("");
  });

  test("a limit typed here is honoured by a real fit, and the stop is named", async ({ page }) => {
    await open(page, "synthetic-domains.refl", [1440, 900], "thickness");
    const hi = page.getByLabel("Nickel thickness upper limit");
    await hi.fill("230");
    await hi.press("Enter");
    await page.getByLabel("Nickel thickness lower limit").fill("190");
    await page.getByLabel("Nickel thickness lower limit").press("Enter");
    // Lower above upper: refused in a sentence, nothing changes.
    const lo = page.getByLabel("Nickel thickness lower limit");
    await lo.fill("260");
    await lo.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "The lower limit must be below the upper limit." })).toBeVisible();
    await lo.fill("190");
    await lo.press("Enter");
    let sent: { name: string; min: number; max: number }[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent = (JSON.parse(r.postData() ?? "{}") as { parameters: typeof sent }).parameters;
    });
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
    const asked = sent.find((p) => p.name === "L1.thickness")!;
    expect([asked.min, asked.max], "the typed limits are what the fit used").toEqual([190, 230]);
    const end = await num(cell(page, "Nickel thickness"));
    expect(Math.min(Math.abs(end - 190), Math.abs(end - 230)), "the value ends at a bound").toBeLessThan(0.5);
    await expect(page.locator(".qzk-wsl-widen")).toHaveCount(0); // a limit somebody typed is not widened for them
  });

  test("a stop at a limit nobody typed says so and widens in one click", async ({ page }) => {
    await open(page, "synthetic-domains.refl", [1440, 900], "thickness");
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
    await expect(page.locator(".qzk-wsl-note", { hasText: /at limit 300/ })).toBeVisible();
    await page.locator(".qzk-wsl-widen").click();
    const hi = page.getByLabel("Nickel thickness upper limit");
    expect(Number(await hi.inputValue())).toBeGreaterThan(300);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(hi).toHaveValue("");
  });

  test("a grouped value: sliding R3's magnetic SLD moves its group, not the others", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Reflectometry workspace…");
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
    await thumbDrag(page, slider(page, "Nickel mSLD"), 0.85);
    const after = [await shown("R1"), await shown("R2"), await shown("R3"), await shown("R4")];
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[3]).toBe(after[2]);
  });
});
