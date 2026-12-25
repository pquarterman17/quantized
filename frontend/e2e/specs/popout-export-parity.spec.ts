// A plot exports the same from a window of its own as from the main window: the request (the figure spec) and the picture
// (the PNG the renderer sends back) are identical, for "Copy figure" (the same renderer and spec as "Export figure…"), and the
// shortcut works in the window the plot is in (plans/MULTI_WINDOW_PLAN.md step 5, rule 5: exports render from the plot's state).

import { expect, test, type Request } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Q = { __qz: { useApp: { getState: () => { plotWindows: { id: string }[]; focusedWindowId: string | null } } } };

test("Copy figure from a popped plot sends the same request and gets the same picture as in the main window", async ({ page, context }) => {
  test.setTimeout(120_000);
  const seen: { body: string; png: string }[] = [];
  let asked = 0;
  await context.route("**/api/export/figure", async (route, request: Request) => {
    asked++;
    const res = await route.fetch();
    const buf = await res.body();
    seen.push({ body: request.postData() ?? "", png: buf.toString("base64") });
    await route.fulfill({ response: res, body: buf });
  });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("decay-err.csv"));
  await waitForDatasetCount(page, 1);
  const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows[0]!.id);
  const copyFrom = async (p: typeof page, mod: string) => {
    const before = seen.length;
    await p.keyboard.press(`${mod}+j`);
    // one copy asks for all its formats at once (before any answer): wait until every one asked has been answered
    await expect.poll(() => seen.length > before && seen.length === asked, { timeout: 30_000 }).toBe(true);
  };
  // in the main window
  await page.locator(".qzk-win-body, .qzk-plotwin, .u-over").first().click({ position: { x: 20, y: 20 } }).catch(() => undefined);
  await expect.poll(() => page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().focusedWindowId)).toBe(id);
  await copyFrom(page, "Control");
  // popped out
  const sel = `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`;
  const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(sel).first().getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped .uplot canvas");
  await popup.locator(".qzk-win-popped .u-over").click({ position: { x: 30, y: 30 } });
  await copyFrom(popup, "Control");
  // one copy asks the renderer for each format it puts on the clipboard (PNG, and an SVG where it is wanted): the same ones in
  // the same order, each with the same request and the same answer
  expect(seen.length % 2).toBe(0);
  const half = seen.length / 2;
  const inMain = seen.slice(0, half), popped = seen.slice(half);
  expect(half).toBeGreaterThan(0);
  const byFmt = (xs: typeof seen) => new Map(xs.map((x) => [JSON.parse(x.body).fmt as string, x]));
  const m = byFmt(inMain), p = byFmt(popped);
  expect([...p.keys()].sort()).toEqual([...m.keys()].sort());
  for (const [fmt, a] of m) {
    expect(a.body.length).toBeGreaterThan(50);
    expect(p.get(fmt)!.body, `${fmt}: the request`).toBe(a.body);
    expect(a.png.length).toBeGreaterThan(1000);
    // a PNG is byte for byte the same; an SVG carries a creation date and generated ids, so it is compared without them
    const norm = (b64: string) => fmt === "png" ? b64 : Buffer.from(b64, "base64").toString("utf8").replace(/<dc:date>[^<]*<\/dc:date>/g, "").replace(/(id=|href=|xlink:href=|clip-path=)"[^"]*"|url\(#[^)]*\)|#[A-Za-z0-9]+/g, "");
    expect(norm(p.get(fmt)!.png), `${fmt}: the answer`).toBe(norm(a.png));
  }
});
