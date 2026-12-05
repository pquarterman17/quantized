// shared: a browser on the audit server with aud.csv open
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../frontend/package.json", import.meta.url));
const { chromium } = require("playwright-core");
import { INIT } from "./detect.mjs";
import path from "node:path"; import fs from "node:fs";
export const DATA = path.resolve(new URL("./data/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
export const HERE = (process.env.TEXT_SCREEN_OUT ?? "out").replace(/\/?$/, "/");
fs.mkdirSync(HERE + "shots", { recursive: true }); fs.mkdirSync(HERE + "res", { recursive: true });
export async function open(port, csv = "aud.csv") {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: +(process.env.VW||1600), height: +(process.env.VH||1050) }, acceptDownloads: true, colorScheme: process.env.SCHEME || "light" });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => console.log("PAGEERR", String(e).slice(0, 200)));
  if (process.env.DBGSHAPE) await page.route("**/uplotShapes-*.js", async (route) => {
    const r = await route.fetch(); let b = await r.text();
    const n = "S.onSelect?.(_);let E=Date.now()";
    console.log("patched", b.includes(n));
    b = b.replace(n, "S.onSelect?.(_);console.log('DBG hit',_,JSON.stringify($),Date.now(),typeof S.onOpen);let E=Date.now()");
    await route.fulfill({ response: r, body: b });
  });
  await page.goto(`http://127.0.0.1:${port}/?harness&token=${process.env.QZ_API_TOKEN || process.env.QZT}`);
  await page.locator(".qzk-library").waitFor();
  await page.waitForFunction(() => Boolean(window.__qz));
  const palette = async (label) => {
    for (let i = 0; i < 4; i++) {
      try {
        await page.keyboard.press("Escape");
        await page.keyboard.press("Control+k");
        await page.getByPlaceholder("Type a command…").fill(label, { timeout: 2000 });
        const item = page.locator(".qz-cmdk-item", { hasText: label }).first();
        await item.waitFor({ timeout: 2000 });
        await item.click();
        return true;
      } catch {}
    }
    return false;
  };
  const fc = page.waitForEvent("filechooser");
  await palette("Import data…");
  (await fc).setFiles(path.isAbsolute(csv) ? csv : DATA + "/" + csv);
  await page.waitForFunction(() => window.__qz.useApp.getState().datasets.length > 0);
  await page.waitForTimeout(2500);
  const shot = (n) => page.screenshot({ path: `${HERE}shots/${n}.png` });
  /** every tab of the dialog on top: its text (labels, options) and a shot */
  const dumpDialog = async (tag) => {
    const dlg = page.getByRole("dialog").last();
    if (!(await dlg.count())) { console.log(tag, "NO DIALOG"); return false; }
    const tabs = (await dlg.getByRole("tab").allInnerTexts().catch(() => [])).map((t) => t.trim());
    const names = async () => (await dlg.locator("input,select,button,textarea").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") || e.getAttribute("title") || e.closest("label")?.innerText || e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean))).join(" ; ");
    console.log("##", tag, "tabs", tabs.join(", "));
    if (!tabs.length) { console.log(await names()); await dlg.screenshot({ path: `${HERE}shots/${tag}.png` }).catch(() => {}); return true; }
    for (const t of tabs) {
      await dlg.getByRole("tab", { name: t, exact: true }).click();
      await page.waitForTimeout(300);
      console.log("  --", t, "::", await names());
      await dlg.screenshot({ path: `${HERE}shots/${tag}_${t.replace(/\W+/g, "_")}.png` });
    }
    return true;
  };
  return { browser, page, palette, shot, dumpDialog };
}
