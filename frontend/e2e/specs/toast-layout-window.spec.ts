// Toasts in the window layout at a normal size: a failure, a prompt with three buttons and a stack of several keep their whole
// text, their x and their buttons (fully visible, nothing on top of them), and none covers an axis title or tick label of a plot.
// 1280x720 and 1920x1080, the Style panel open and closed, the Library open and folded. The pictures are for looking at.

import { expect, test, type Page } from "@playwright/test";

import { pickLayout } from "../utils/actionBar";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { toastsAtRest } from "../utils/motion";
import { runPaletteCommand } from "../utils/palette";
import { plotsFitTheirBoxes } from "../utils/plotsFit";

type R = { l: number; t: number; r: number; b: number };
type Qz = { __qz: { toast(msg: string, kind?: string, opts?: object): void } };

const LONG_FAILURE =
  "Could not import long-instrument-export-2026-12-19-run-0042.dat: the header block ends before the column names, " +
  "so no column could be told apart (line 3 of 4,812). Open it with Import > Delimited text and set the header rows by hand.";

async function raise(page: Page, which: "failure" | "restore" | "three"): Promise<void> {
  await page.evaluate(([w, long]) => {
    const t = (window as unknown as Qz).__qz.toast;
    const prompt = () => t("Recovered previous session (3 datasets, 12/19/2026, 9:41:07 PM) \u2014 Append, Replace or Discard?", "info",
      { actions: ["Append", "Replace", "Discard"].map((label) => ({ label, onClick: () => undefined })), ttlMs: 600_000 });
    if (w === "failure") t(long as string, "danger", { ttlMs: 600_000 });
    else if (w === "restore") prompt();
    else {
      t(long as string, "danger", { ttlMs: 600_000 });
      prompt();
      t("added \u201Cdataset-b\u201D to \u201CGraph1\u201D", "ok", { ttlMs: 600_000 });
    }
  }, [which, LONG_FAILURE] as const);
  await expect(page.locator(".qzk-toast").first()).toBeVisible();
  await toastsAtRest(page); // the toast slides in: measure it where it comes to rest
  await page.mouse.move(300, 12); // off every toast: a toast that appears under the pointer would show itself hovered
}

/** Axis text strips of every plot, and every toast; what overlaps, what is cut off, what is covered. */
async function audit(page: Page, axes = true) {
  return page.evaluate((checkAxes) => {
    const box = (e: Element): R => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const hit = (a: R, b: R) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    const problems: string[] = [];
    const toasts = [...document.querySelectorAll(".qzk-toast")];
    for (const t of toasts) {
      const tb = box(t);
      const name = (t.textContent ?? "").slice(0, 30);
      for (const u of checkAxes ? document.querySelectorAll(".uplot") : []) {
        const over = u.querySelector(".u-over");
        if (!over) continue;
        const p = box(u);
        const f = box(over);
        if (hit(tb, { l: p.l, t: f.b, r: p.r, b: p.b })) problems.push(`"${name}" covers a plot's X axis text`);
        if (hit(tb, { l: p.l, t: p.t, r: f.l, b: p.b })) problems.push(`"${name}" covers a plot's Y axis text`);
      }
      if (tb.l < -1 || tb.t < -1 || tb.r > innerWidth + 1 || tb.b > innerHeight + 1)problems.push(`"${name}" is partly off the screen ${JSON.stringify(tb)} in ${innerWidth}x${innerHeight}`);
      for (const b of t.querySelectorAll("button")) {
        const bb = box(b);
        const label = (b.textContent || b.getAttribute("aria-label") || "x").trim();
        if (bb.l < tb.l - 0.5 || bb.r > tb.r + 0.5 || bb.t < tb.t - 0.5 || bb.b > tb.b + 0.5) problems.push(`button ${label} is not inside its toast`);
        const at = document.elementFromPoint((bb.l + bb.r) / 2, (bb.t + bb.b) / 2);
        if (!(at && (at === b || b.contains(at)))) problems.push(`button ${label} is covered`);
      }
    }
    return problems;
  }, axes);
}

/** A toast whose text is not cut: its message is as wide as its content. */
const whole = (page: Page, text: RegExp) => page.locator(".qzk-toast", { hasText: text }).locator(".qzk-toast-msg").evaluate((m) => m.scrollWidth <= m.clientWidth + 1 && m.scrollHeight <= m.clientHeight + 1);

async function setup(page: Page, size: [number, number], styleOpen: boolean, libraryOpen: boolean): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "New Graph Window");
  await pickLayout(page, "Tile all");
  if (!styleOpen) await page.getByTitle(/^Close/).last().click().catch(() => undefined);
  if (!libraryOpen) await page.getByRole("button", { name: "Library panel", exact: true }).click();
  await plotsFitTheirBoxes(page); // the plots have taken the new layout's size
}

const SIZES: [number, number][] = [[1280, 720], [1920, 1080]];
for (const size of SIZES) for (const styleOpen of [true, false]) for (const libraryOpen of [true, false]) {
  const name = `${size[0]}x${size[1]}, Style ${styleOpen ? "open" : "closed"}, Library ${libraryOpen ? "open" : "folded"}`;
  test(`failure, restore prompt and a stack of three stay whole and clear of the axes (${name})`, async ({ page }) => {
    await setup(page, size, styleOpen, libraryOpen);
    const shot = (what: string) => page.screenshot({ path: test.info().outputPath(`u12-toastwin-${size[0]}-${styleOpen ? "style" : "nostyle"}-${libraryOpen ? "lib" : "nolib"}-${what}.png`) });

    await raise(page, "failure");
    await shot("failure");
    expect(await audit(page)).toEqual([]);
    if (libraryOpen) expect(await whole(page, /Could not import/), "the whole failure is readable").toBe(true);
    else {
      await page.locator(".qzk-toast", { hasText: /Could not import/ }).hover(); // the folded Library: the text shows in full on hover
      expect(await whole(page, /Could not import/), "the whole failure shows on hover").toBe(true);
      expect(await audit(page, false), "hovered: whole, on screen, buttons clickable (it may lie over the plot while the user reads it)").toEqual([]);
      await shot("failure-hover");
    }
    await page.locator(".qzk-toast", { hasText: /Could not import/ }).getByRole("button", { name: "Dismiss notification" }).click();
    await expect(page.locator(".qzk-toast", { hasText: /Could not import/ })).toHaveCount(0);

    await raise(page, "restore");
    for (const label of ["Append", "Replace", "Discard"]) await expect(page.getByRole("button", { name: label })).toBeVisible();
    await shot("restore");
    expect(await audit(page)).toEqual([]);
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator(".qzk-toast", { hasText: /Recovered previous session/ })).toHaveCount(0);

    await raise(page, "three");
    await expect(page.locator(".qzk-toast")).toHaveCount(3);
    await shot("three");
    expect(await audit(page)).toEqual([]);
    if (libraryOpen) expect(await whole(page, /Could not import/)).toBe(true);
  });
}

