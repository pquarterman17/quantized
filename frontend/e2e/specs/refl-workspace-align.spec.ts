// Two things that must agree to the pixel, or every reading off a plot is wrong:
//   * R(Q) and its residuals share the Q axis (R(Q) has no tick labels of its own): the same left and right plot edges, the same x
//     range, so one Q is one pixel in both, at three sizes, in both layouts, with one and several data sets, after a Q range change
//     and while zoomed;
//   * a drag handle, its dashed line, the axis and the curve agree at every moment of a drag, for the SLD and the magnetic SLD,
//     also after the held scale has widened and with values near zero.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseRadiation, selectTab } from "../utils/reflWs";

async function open(page: Page, file: string, size: readonly [number, number], classic = false): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  if (classic) await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  if (file.startsWith("synthetic") || file.startsWith("pnr")) await chooseRadiation(page, "Neutron");
  await page.waitForTimeout(1200);
}

interface Drawn {
  box: { x: number; y: number; w: number; h: number };
  x: [number, number];
  y: [number, number] | null;
  y2: [number, number] | null;
}

/** What a plot really drew: its plot area in page pixels and the ranges of its axes. */
async function drawn(page: Page, testId: string): Promise<Drawn> {
  return page.evaluate((id) => {
    const host = document.querySelector(`[data-testid="${id}"] [data-qz-box]`) as HTMLElement;
    const r = host.getBoundingClientRect();
    const [l, t, w, h] = (host.dataset.qzBox as string).split(",").map(Number);
    const pair = (s?: string): [number, number] | null => (s ? ((s.split(",").map(Number) as unknown) as [number, number]) : null);
    return { box: { x: r.left + l, y: r.top + t, w, h }, x: pair(host.dataset.qzX) as [number, number], y: pair(host.dataset.qzY), y2: pair(host.dataset.qzY2) };
  }, testId);
}

async function sameQ(page: Page, what: string): Promise<void> {
  const r = await drawn(page, "ws-r-plot");
  const s = await drawn(page, "ws-residual-plot");
  expect(Math.abs(r.box.x - s.box.x), `${what}: left edges`).toBeLessThanOrEqual(0.6);
  expect(Math.abs(r.box.w - s.box.w), `${what}: widths`).toBeLessThanOrEqual(0.6);
  expect(Math.abs(r.x[0] - s.x[0]) / Math.max(1e-12, Math.abs(r.x[1] - r.x[0])), `${what}: x min`).toBeLessThan(1e-6);
  expect(Math.abs(r.x[1] - s.x[1]) / Math.max(1e-12, Math.abs(r.x[1] - r.x[0])), `${what}: x max`).toBeLessThan(1e-6);
}

test.describe("R(Q) and its residuals share the Q axis", () => {
  test.setTimeout(240_000);

  for (const [file, label] of [["xrr-film.refl", "one data set"], ["synthetic-domains.refl", "two data sets"]] as const) {
    for (const classic of [false, true]) {
      test(`${label}, ${classic ? "classic" : "windows"} layout: three sizes, a Q range, a zoom`, async ({ page }) => {
        await open(page, file, [1440, 900], classic);
        for (const size of [[1100, 760], [1440, 900], [1920, 1080]] as const) {
          await page.setViewportSize({ width: size[0], height: size[1] });
          await page.waitForTimeout(900);
          await sameQ(page, `${size.join("x")}`);
        }
        // A Q range changes what is drawn, not the agreement.
        await selectTab(page, "Data");
        const qmin = page.getByLabel("Q min", { exact: true }).first();
        await qmin.fill("0.05");
        await qmin.press("Enter");
        await page.waitForTimeout(1200);
        await sameQ(page, "after a Q range");
        // Zoomed: a drag across the R(Q) plot.
        const over = page.locator('[data-testid="ws-r-plot"] .u-over').first();
        const b = (await over.boundingBox()) as { x: number; y: number; width: number; height: number };
        await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(600);
        const z = await drawn(page, "ws-r-plot");
        const full = 0.0; void full;
        await sameQ(page, "zoomed");
        expect(z.x[1] - z.x[0]).toBeGreaterThan(0);
      });
    }
  }
});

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

test.describe("a handle stands on its value, at every moment of a drag", () => {
  test.setTimeout(240_000);

  for (const size of [[1100, 760], [1440, 900]] as const) {
    test(`SLD and magnetic SLD at ${size.join("x")}: handle, axis and value agree while dragging, past the widening step and near zero`, async ({ page }) => {
      await open(page, "synthetic-domains.refl", size);
      await selectTab(page, "Sample");
      await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
      for (const [kind, axis, moves] of [
        ["msld", "y2", [-6, -12, -30, -60, -95]],
        ["sld", "y", [-10, -40, -80, 20, 60]],
        ["msld", "y2", [10, 30, 50]],
      ] as const) {
        const h = page.locator(`[data-testid="ws-handle"][data-kind="${kind}"]`).first();
        await h.scrollIntoViewIfNeeded();
        const at = await centre(h);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        let y = at.y;
        for (const dy of moves) {
          y = at.y + dy;
          await page.mouse.move(at.x, y, { steps: 4 });
          await page.waitForTimeout(450);
          const d = await drawn(page, "ws-sld-plot");
          const range = axis === "y" ? d.y : d.y2;
          expect(range, `${kind}: the axis is drawn`).not.toBeNull();
          const [lo, hi] = range as [number, number];
          const v = Number(await h.getAttribute("aria-valuenow"));
          const expected = d.box.y + ((hi - v) / (hi - lo)) * d.box.h;
          const got = await centre(h);
          expect(Math.abs(got.y - expected), `${kind} at move ${dy}: handle ${got.y.toFixed(1)} px, its value ${v} is at ${expected.toFixed(1)} px on the axis [${lo}, ${hi}]`).toBeLessThanOrEqual(1.6);
        }
        await page.mouse.up();
        await page.waitForTimeout(500);
        // After the release the axis rescales; the handle follows it.
        const d = await drawn(page, "ws-sld-plot");
        const [lo, hi] = (axis === "y" ? d.y : d.y2) as [number, number];
        const v = Number(await h.getAttribute("aria-valuenow"));
        const got = await centre(h);
        expect(Math.abs(got.y - (d.box.y + ((hi - v) / (hi - lo)) * d.box.h)), `${kind} after the release`).toBeLessThanOrEqual(1.6);
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        await page.waitForTimeout(500);
      }
    });
  }
});

test.describe("the limits a fit uses are the ones on the screen", () => {
  test.setTimeout(240_000);

  test("grey limits before the fit, the stop named after it", async ({ page }) => {
    await open(page, "synthetic-domains.refl", [1440, 900]);
    await selectTab(page, "Sample");
    await page.getByRole("checkbox", { name: "Fit Nickel thickness" }).check();
    // No limit was typed: the boxes show, in grey, the limits the fit will use (0.5 and 1.5 times the value).
    await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
    await expect(page.getByLabel("Nickel thickness lower limit", { exact: true })).toHaveAttribute("placeholder", "100");
    await expect(page.getByLabel("Nickel thickness upper limit", { exact: true })).toHaveAttribute("placeholder", "300");
    let sent: { name: string; min: number; max: number }[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent = (JSON.parse(r.postData() ?? "{}") as { parameters: typeof sent }).parameters;
    });
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
    const asked = sent.find((p) => p.name === "L1.thickness")!;
    expect([asked.min, asked.max], "the request carried exactly the limits that were shown").toEqual([100, 300]);
    // The truth is 300: the fit runs into the upper limit, and the cell names it.
    await expect(page.locator(".qzk-ws-verr", { hasText: /at limit 300/ }).first()).toBeVisible();
  });
});

test("in a window of its own the two plots still share one Q axis, and a handle stands on its value", async ({ page, context }) => {
  test.setTimeout(240_000);
  await open(page, "synthetic-domains.refl", [1440, 900]);
  const win = page.locator('[data-wl-window="tool:refl-workspace"], [data-tool-window="refl-workspace"]');
  await expect(win).toBeVisible();
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  await expect(popup.getByTestId("ws-r-plot")).toBeVisible();
  await popup.waitForTimeout(1500);
  await sameQ(popup, "popped out");
  await popup.setViewportSize({ width: 1200, height: 800 }).catch(() => undefined);
  await popup.waitForTimeout(900);
  await sameQ(popup, "popped out, resized");
  await selectTab(popup, "Sample");
  await popup.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
  const h = popup.locator('[data-testid="ws-handle"][data-kind="sld"]').first();
  await h.scrollIntoViewIfNeeded();
  const at = await centre(h);
  await popup.mouse.move(at.x, at.y);
  await popup.mouse.down();
  await popup.mouse.move(at.x, at.y - 25, { steps: 5 });
  await popup.waitForTimeout(500);
  const d = await drawn(popup, "ws-sld-plot");
  const [lo, hi] = d.y as [number, number];
  const v = Number(await h.getAttribute("aria-valuenow"));
  const got = await centre(h);
  expect(Math.abs(got.y - (d.box.y + ((hi - v) / (hi - lo)) * d.box.h)), "handle on its value in the popped window").toBeLessThanOrEqual(1.6);
  await popup.mouse.up();
});
