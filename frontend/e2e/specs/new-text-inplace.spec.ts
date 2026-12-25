// GUI redesign 5.3: new text on the plot is typed where it will stand. Real
// Chromium: a menu closing hands the focus back, which would close the box,
// and the text must land where it was typed.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Note = { x: number; y: number; text: string };
type Qz = { __qz: { useApp: { getState: () => { annotations: Note[]; history: unknown[]; plotTool: string; setDrawShapeKind: (k: string) => void } } } };
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as Qz).__qz.useApp.getState();
    return { notes: s.annotations.map((a) => a.text), at: s.annotations.map((a) => [a.x, a.y]), steps: s.history.length, tool: s.plotTool };
  });
const box = (page: Page) => page.getByTestId("inplace-text-input");
const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

async function open(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  const over = page.locator(".qzk-stage .u-over").first();
  await expect(over).toBeVisible();
  await page.evaluate(() => document.fonts.load("12px Arimo").then(() => undefined));
  return (await over.boundingBox())!;
}

test.describe("New text typed in place @core", () => {
  test("right-click, Add text here: Enter adds it at the click as one undo step; Escape and an empty box add nothing", async ({ page }) => {
    const o = await open(page);
    const at = { x: o.x + o.width * 0.25, y: o.y + o.height * 0.3 };
    const add = async () => {
      await page.mouse.click(at.x, at.y, { button: "right" });
      await page.getByRole("menuitem", { name: "Add text here" }).click();
      await expect(box(page)).toBeFocused();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    const { steps } = await state(page);
    await add();
    await page.keyboard.press("Enter");
    await expect(box(page)).toHaveCount(0);
    await add();
    await page.keyboard.type("Never kept");
    await page.keyboard.press("Escape");
    await expect(box(page)).toHaveCount(0);
    expect(await state(page)).toMatchObject({ notes: [], steps });

    await add();
    const b = (await box(page).boundingBox())!;
    expect(Math.abs(b.x - at.x)).toBeLessThan(24);
    expect(b.y).toBeLessThan(at.y);
    expect(b.y + b.height).toBeGreaterThan(at.y - 24);
    await page.keyboard.type("Tc onset");
    await shot(page, "text-typing");
    await page.keyboard.press("Enter");
    await expect.poll(() => state(page)).toMatchObject({ notes: ["Tc onset"], steps: steps + 1, tool: "pointer" });
    await shot(page, "text-added");
    await page.keyboard.press("Control+z");
    await expect.poll(() => state(page).then((s) => s.notes)).toEqual([]);
  });

  test("at the right edge of the graph the box and More… stay inside the graph", async ({ page }) => {
    const o = await open(page);
    await page.mouse.click(o.x + o.width - 10, o.y + o.height * 0.7, { button: "right" });
    await page.getByRole("menuitem", { name: "Add text here" }).click();
    await expect(box(page)).toBeFocused();
    const stage = (await page.locator(".qzk-stage").first().boundingBox())!;
    for (const part of [box(page), page.getByTestId("inplace-text-more")]) {
      const b = (await part.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(stage.x);
      expect(b.x + b.width).toBeLessThanOrEqual(stage.x + stage.width);
      expect(b.y).toBeGreaterThanOrEqual(stage.y);
    }
    await shot(page, "text-edge");
    await page.keyboard.press("Escape");
  });

  test("the text-box tool: a click opens the box there, a click elsewhere keeps the text", async ({ page }) => {
    const o = await open(page);
    await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().setDrawShapeKind("textbox"));
    await page.mouse.click(o.x + o.width * 0.2, o.y + o.height * 0.4);
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("Sample 12");
    await page.mouse.click(o.x + o.width * 0.8, o.y + o.height * 0.8);
    await expect.poll(() => state(page).then((s) => s.notes)).toEqual(["Sample 12"]);
  });
});
