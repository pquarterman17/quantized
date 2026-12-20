// Figure Page, Placement "free": every one of the 8 resize handles must resize from anywhere on its VISIBLE area, a press in the
// panel body still moves. The handles sit half outside the panel and the panel clips (overflow: hidden), so a press on a handle's
// visible centre must hit the handle, not the panel under it. Real Chromium: jsdom has no layout, no clipping, no hit testing.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

async function openFreePage(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  await win.getByLabel("Placement").selectOption("free");
  const canvas = win.getByRole("group", { name: "Page layout" });
  await expect(canvas).toBeVisible();
  return { win, canvas };
}

const NAMES = ["lt", "t", "rt", "r", "rb", "b", "lb", "l"];

test("a press on the visible centre of any resize handle resizes, a press in the body moves @core", async ({ page }) => {
  const { win, canvas } = await openFreePage(page);
  const panel = canvas.locator("[data-free-panel]").first();
  await expect(panel).toBeVisible();
  await panel.click(); // pick it: the handles show on the picked panel
  const handles = panel.locator("[data-handle]");
  await expect(handles).toHaveCount(8);
  await page.screenshot({ path: test.info().outputPath("u12-handles.png") });

  // What a press at the visible centre of each handle lands on.
  const hit = await page.evaluate((names) => {
    const out: Record<string, string> = {};
    for (const n of names) {
      const h = document.querySelector(`[data-handle='${n}']`) as HTMLElement;
      const r = h.getBoundingClientRect();
      const p = h.closest("[data-free-panel]")!.getBoundingClientRect();
      // the whole handle square
      const l = r.left, rr = r.right, t = r.top, b = r.bottom; void p;
      const el = document.elementFromPoint((l + rr) / 2, (t + b) / 2) as HTMLElement | null;
      out[n] = el?.getAttribute("data-handle") ?? `OTHER:${el?.tagName}`;
    }
    return out;
  }, NAMES);
  for (const n of NAMES) expect(hit[n], `handle ${n}`).toBe(n);
  void win;
});

type Box = { l: number; t: number; w: number; h: number };
const boxOf = (page: Page): Promise<Box> => page.evaluate(() => {
  const r = (document.querySelector("[data-free-panel]") as HTMLElement).getBoundingClientRect();
  return { l: r.left, t: r.top, w: r.width, h: r.height };
});
/** The centre of the handle square a user sees and aims at (the whole square must be drawn: no clipped half). */
const visibleCentre = (page: Page, n: string) => page.evaluate((name) => {
  const h = document.querySelector(`[data-handle='${name}']`) as HTMLElement;
  const r = h.getBoundingClientRect();
  const p = h.closest("[data-free-panel]")!.getBoundingClientRect();
  const l = r.left, rr = r.right, t = r.top, b = r.bottom; void p;
  return { x: (l + rr) / 2, y: (t + b) / 2 };
}, n);

const SIZES: [string, number, number][] = [["normal", 0, 0], ["small", -1, -1]];
for (const [label] of SIZES) {
  test(`real presses on every handle resize (${label} panel, page edge) @core`, async ({ page }) => {
    const { canvas } = await openFreePage(page);
    const panel = canvas.locator("[data-free-panel]").first();
    await panel.click();
    const cb = (await canvas.boundingBox())!;
    if (label === "small") { // shrink with the rb handle to ~30 x 24 px, then park it in the page's top left corner
      const b0 = await boxOf(page);
      const c = await visibleCentre(page, "rb");
      await page.mouse.move(c.x, c.y); await page.mouse.down();
      await page.mouse.move(b0.l + 30, b0.t + 24, { steps: 6 }); await page.mouse.up();
      await expect(panel.locator("[data-handle]")).toHaveCount(8);
    }
    // the panel parked against the page's top-left edge: a body drag with Shift (no snap)
    const b1 = await boxOf(page);
    await page.keyboard.down("Shift");
    await page.mouse.move(b1.l + b1.w / 2, b1.t + b1.h / 2); await page.mouse.down();
    await page.mouse.move(cb.x + b1.w / 2 - 40, cb.y + b1.h / 2 - 40, { steps: 6 }); await page.mouse.up();
    await page.keyboard.up("Shift");
    const edge = await boxOf(page);
    expect(Math.abs(edge.l - cb.x)).toBeLessThan(2);
    expect(Math.abs(edge.t - cb.y)).toBeLessThan(2);
    await page.screenshot({ path: test.info().outputPath(`u12-edge-${label}.png`) });
    // each handle: a press at its visible centre and a 6 px pull must change the SIZE (a move leaves w and h alone)
    const pull: Record<string, [number, number, "w" | "h"]> = {
      rb: [6, 6, "w"], r: [6, 0, "w"], b: [0, 6, "h"], lb: [-0, 6, "h"], lt: [0, 0, "w"], t: [0, 0, "h"], rt: [6, 0, "w"], l: [0, 0, "w"],
    };
    for (const n of NAMES) {
      const before = await boxOf(page);
      const c = await visibleCentre(page, n);
      const [dx, dy] = n.includes("l") || n === "t" ? [4, 4] : [-3, -3]; // inward, so the page edge never stops it
      await page.keyboard.down("Shift");
      await page.mouse.move(c.x, c.y); await page.mouse.down();
      await page.mouse.move(c.x + dx, c.y + dy, { steps: 3 }); await page.mouse.up();
      await page.keyboard.up("Shift");
      const after = await boxOf(page);
      const resized = Math.abs(after.w - before.w) > 0.5 || Math.abs(after.h - before.h) > 0.5;
      expect(resized, `handle ${n}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`).toBe(true);
    }
    void pull;
  });
}




test("a resize by a handle takes the box out of the app's defaults (rectAuto cleared), as a move does", async ({ page }) => {
  const { canvas } = await openFreePage(page);
  const auto = () => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState(): { pageSession: { slots: { rectAuto?: boolean }[] } } } } }).__qz.useApp.getState().pageSession.slots[0]?.rectAuto);
  const panel = canvas.locator("[data-free-panel]").first();
  await panel.click();
  expect(await auto(), "a box the app placed is its default").toBe(true);
  const c = await visibleCentre(page, "rb");
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x - 30, c.y - 20, { steps: 4 });
  await page.mouse.up();
  expect(await auto(), "the user resized it: the box is theirs").toBeUndefined();
});
