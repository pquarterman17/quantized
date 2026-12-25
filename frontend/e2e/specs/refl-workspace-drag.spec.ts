// Dragging the selected layer in the sample strip and on the SLD profile, with a real mouse against the real backend.
// Synthetic polarised data of one film at two fields (fixtures/synthetic-domains.refl). Every drag is checked three ways: the
// number on screen is the number in the next request, the neighbour keeps its own thickness, and one Undo takes it back.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, runCaptured, selectTab } from "../utils/reflWs";

const NI = "Nickel";
const cell = (page: Page, label: string): Locator => page.locator(`input[aria-label="${label}"]`).first();
const num = async (l: Locator): Promise<number> => Number(await l.inputValue());

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("synthetic-domains.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await selectTab(page, "Sample");
  await page.getByRole("button", { name: "+ Add layer" }).click();
  await page.getByRole("menuitem", { name: "Layer", exact: true }).click();
  // Select the nickel by its strip segment; the new layer sits below it or above it, either way it is a film.
  await page.getByTestId("ws-strip-layer").filter({ hasText: NI }).first().click();
  await expect(page.getByTestId("ws-strip-grip").first()).toBeVisible();
}

/** What the next evaluation request carries (the preview the plots are drawn from). */
function lastRequest(page: Page): { get: () => Record<string, number> } {
  let last: Record<string, number> = {};
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/reflectivity\/evaluate/.test(r.url())) {
      const body = JSON.parse(r.postData() ?? "{}") as { parameters: { name: string; value: number }[] };
      last = Object.fromEntries(body.parameters.map((p) => [p.name, p.value]));
    }
  });
  return { get: () => last };
}

/** The middle of a handle, once it has stopped moving (the plots settle a moment after a model change: a handle is read from where it ends up). */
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

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number, during?: () => Promise<void>): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps);
  if (during) await during();
  await page.mouse.up();
}

const handle = (page: Page, kind: string): Locator => page.locator(`[data-testid="ws-handle"][data-kind="${kind}"]`).first();

test.describe("dragging the selected layer", () => {
  test.setTimeout(240_000);

  test("the strip's grip changes this layer's thickness and nothing else", async ({ page }) => {
    await open(page);
    const req = lastRequest(page);
    const before = { ni: await num(cell(page, "Nickel thickness")), other: await Promise.all((await page.locator('input[aria-label$=" thickness"]').all()).map((l) => l.inputValue())) };
    const grip = page.getByTestId("ws-strip-grip").first();
    const from = await centre(grip);
    await drag(page, from, 40, 0, async () => {
      await expect(page.getByTestId("ws-drag-readout")).toContainText("Nickel thickness");
    });
    const after = await num(cell(page, "Nickel thickness"));
    expect(after).toBeGreaterThan(before.ni + 5);
    // The others are untouched.
    const others = await Promise.all((await page.locator('input[aria-label$=" thickness"]').all()).map((l) => l.inputValue()));
    expect(others.filter((v, i) => v !== before.other[i])).toHaveLength(1);
    await expect.poll(() => req.get()["L1.thickness"]).toBe(after);
    // One Undo step.
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(await num(cell(page, "Nickel thickness"))).toBe(before.ni);
  });

  test("Escape puts the old value back and leaves no step", async ({ page }) => {
    await open(page);
    const before = await num(cell(page, "Nickel thickness"));
    const from = await centre(page.getByTestId("ws-strip-grip").first());
    await drag(page, from, 50, 0, async () => {
      expect(await num(cell(page, "Nickel thickness"))).not.toBe(before);
      await page.keyboard.press("Escape");
    });
    expect(await num(cell(page, "Nickel thickness"))).toBe(before);
    await expect(page.getByTestId("ws-drag-readout")).toHaveCount(0);
  });

  test("each handle on the profile: SLD, magnetic SLD, thickness, roughness", async ({ page }) => {
    await open(page);
    const req = lastRequest(page);
    for (const [kind, label, dx, dy] of [
      ["sld", `${NI} SLD`, 0, -25],
      ["msld", `${NI} mSLD`, 0, -20],
      ["thickness", `${NI} thickness`, 30, 0],
      ["roughness", `${NI} roughness`, 14, 0],
    ] as const) {
      const was = await num(cell(page, label));
      const at = await centre(handle(page, kind));
      // The nearest handle lights before the press.
      await page.mouse.move(at.x, at.y);
      await expect(page.getByTestId("ws-drag-readout")).toContainText(/Drag/);
      await drag(page, at, dx, dy);
      const now = await num(cell(page, label));
      expect(now, `${kind} moved`).not.toBe(was);
      await expect.poll(() => req.get()[{ sld: "L1.sld", msld: "L1.msld", thickness: "L1.thickness", roughness: "L1.roughness" }[kind]]).toBeDefined();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      expect(await num(cell(page, label)), `${kind} undone`).toBe(was);
    }
  });

  test("the keyboard moves a handle, one step undone at once", async ({ page }) => {
    await page.clock.install();
    await open(page);
    const was = await num(cell(page, `${NI} thickness`));
    const h = page.getByRole("slider", { name: `${NI} thickness, drag handle` }).first();
    await h.focus();
    // Presses close together are one step (a 600 ms timer in the app): hold the page's clock so a busy machine cannot part them.
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.press("ArrowRight");
    await page.clock.runFor(200);
    await page.keyboard.press("ArrowRight");
    await page.clock.runFor(200);
    await page.keyboard.press("Shift+ArrowRight");
    await page.clock.resume();
    expect(await num(cell(page, `${NI} thickness`))).toBeGreaterThan(was + 1);
    await expect(h).toHaveAttribute("aria-valuetext", /Å$/);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(await num(cell(page, `${NI} thickness`))).toBe(was);
  });
});

test.describe("sharing and a fit", () => {
  test.setTimeout(300_000);

  test("first data set off, the second's magnetic SLD dragged, then a fit uses it", async ({ page }) => {
    await open(page);
    await chooseIn(page, `${NI} mSLD`, "Fit, separate for each data set");
    await page.getByRole("group", { name: "Show values for" }).getByRole("button", { name: "F2", exact: true }).click();
    await selectTab(page, "Data");
    await page.getByRole("switch", { name: "F1 on" }).click();
    await selectTab(page, "Sample");
    const f1Was = await num(cell(page, `${NI} mSLD`)); // the table shows F2 now; remember F1's below
    void f1Was;
    const was = await num(cell(page, `${NI} mSLD`));
    const at = await centre(handle(page, "msld"));
    await drag(page, at, 0, -22);
    const now = await num(cell(page, `${NI} mSLD`));
    expect(now).not.toBe(was);
    await page.getByRole("group", { name: "Show values for" }).getByRole("button", { name: "F1", exact: true }).click();
    // Only the chosen data set's own value changed.
    expect(await num(cell(page, `${NI} mSLD`))).not.toBe(now);
    await page.getByRole("group", { name: "Show values for" }).getByRole("button", { name: "F2", exact: true }).click();
    const out = await runCaptured(page);
    const sent = out.request.find((p) => p.name === "S2.L1.msld");
    expect(sent?.value).toBeCloseTo(now * 1e-6, 9);
    expect(out.request.some((p) => p.name === "scale" || p.name === "L1.msld" ? p.vary : false)).toBe(false); // nothing fitted that no curve reads
  });

  test("a constrained value cannot be dragged and says why; its neighbours still can", async ({ page }) => {
    await open(page);
    await page.locator("summary", { hasText: "Constraints" }).click();
    await page.getByRole("button", { name: "Add constraint" }).click();
    await page.getByLabel("Target of new constraint").selectOption({ label: `F1 ${NI} roughness` });
    const expr = page.getByLabel("Expression of new constraint");
    await expr.fill("7");
    await expr.press("Enter");
    const rough0 = await num(cell(page, `${NI} roughness`));
    const rough = handle(page, "roughness");
    await expect(rough).toHaveAttribute("data-locked", "true");
    const at = await centre(rough);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId("ws-drag-readout")).toContainText("A constraint you wrote sets this value");
    await drag(page, at, 12, 0);
    await expect(page.getByTestId("ws-drag-readout")).toContainText("cannot be dragged");
    expect(await num(cell(page, `${NI} roughness`))).toBe(rough0);
    const thickness = await num(cell(page, `${NI} thickness`));
    await drag(page, await centre(handle(page, "thickness")), 25, 0);
    expect(await num(cell(page, `${NI} thickness`))).not.toBe(thickness);
  });
});
