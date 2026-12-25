// Screen-versus-export fidelity audit: for each case in fidelity_cases.mjs, set
// the state in the real app, read what uPlot drew, press Export (SVG) and keep
// the request; fidelity_facts.py then replays it and reads what matplotlib drew.
//
//   QZ_URL="http://127.0.0.1:8765/?token=..." node tools/visual/fidelity_audit.mjs OUTDIR [name-filter]
//   uv run python tools/visual/fidelity_facts.py OUTDIR
//   node tools/visual/fidelity_audit.mjs --report OUTDIR
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CASES } from "./fidelity_cases.mjs";
import { report } from "./fidelity_report.mjs";

const require = createRequire(import.meta.url);

async function run(out, filter) {
  const { chromium } = require("playwright");
  const url = new URL(process.env.QZ_URL);
  const token = url.searchParams.get("token");
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true, colorScheme: process.env.QZ_SCHEME ?? "light", timezoneId: process.env.QZ_TZ ?? "America/New_York" });
  await context.addInitScript(() => {
    delete window.showSaveFilePicker;
    localStorage.setItem("qz.panelPrefs", JSON.stringify({ left: "docked", right: "docked", look: "quiet" }));
  });
  // The server's prefs file must not carry state between runs.
  await context.route("**/api/prefs", (r) => r.abort());
  for (const c of CASES.filter((c) => !filter || filter.split(",").some((part) => c.name.includes(part)))) {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
    page.on("response", async (r) => r.status() >= 400 && !r.url().includes("prefs") && errors.push(`${r.status()} ${new URL(r.url()).pathname} ${(await r.text()).slice(0, 300)}`));
    page.on("request", (r) => r.url().includes("figure-hitmap") && writeFileSync(join(out, `${c.name}.preview.json`), r.postData() ?? ""));
    try {
      await page.goto(`${url.origin}/?harness&token=${token}`);
      await page.waitForFunction(() => Boolean(window.__qz));
      await page.evaluate(() => { localStorage.removeItem("qz.autosave"); });
      await page.evaluate(({ data, state, name, dataset }) => {
        const s = window.__qz.useApp.getState();
        s.addDataset({ id: "a", name, data, ...dataset });
        window.__qz.useApp.setState(state ?? {});
      }, { data: c.data, state: c.state, name: c.name, dataset: c.dataset });
      if (c.act) await page.evaluate(c.act);
      await page.waitForSelector(".uplot canvas", { timeout: 10_000 });
      await page.waitForTimeout(700);
      writeFileSync(join(out, `${c.name}.screen.json`), JSON.stringify(await page.evaluate(readScreen), null, 1));
      await page.locator(".uplot").first().screenshot({ path: join(out, `${c.name}.screen.png`) });
      const body = await exportRequest(page);
      writeFileSync(join(out, `${c.name}.request.json`), JSON.stringify(body, null, 1));
      if (process.env.QZ_ROUNDTRIP) await roundTrip(context, url, token, page, body, c.name, out);
      console.log("ok", c.name, errors.join("; "));
    } catch (e) {
      const why = await page.locator('[data-tool-window="figurebuilder"], .qz-toast').allInnerTexts().catch(() => []);
      console.log("FAIL", c.name, String(e).split("\n")[0], errors.join("; "), why.join(" | ").replace(/\s+/g, " ").slice(-300));
    }
    await page.close();
  }
  await browser.close();
}

async function palette(page, label) {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Type a command…").fill(label);
  await page.locator(".qz-cmdk-item", { hasText: label }).first().click();
}

/** Save the workspace, reopen it in a fresh page, export again and report every request field that changed. */
async function roundTrip(context, url, token, page, before, name, out) {
  // The export view must be closed before the menu commands.
  await page.locator('[data-tool-window="figurebuilder"]').getByRole("button", { name: "Close", exact: true }).click().catch(() => {});
  const download = page.waitForEvent("download", { timeout: 15_000 });
  await palette(page, "Save workspace as…");
  const save = page.getByRole("dialog").getByRole("button", { name: /^(Save|OK)$/ });
  if (await save.count()) await save.click();
  const file = join(out, `${name}.dwk`);
  await (await download).saveAs(file);
  const next = await context.browser().newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await next.route("**/api/prefs", (r) => r.abort());
  const p2 = await next.newPage();
  await p2.goto(`${url.origin}/?harness&token=${token}`);
  await p2.waitForFunction(() => Boolean(window.__qz));
  const chooser = p2.waitForEvent("filechooser", { timeout: 15_000 });
  await p2.evaluate(() => 0);
  await palette(p2, "Open workspace (.dwk)…");
  await (await chooser).setFiles(file);
  await p2.waitForSelector(".uplot canvas", { timeout: 15_000 });
  await p2.waitForTimeout(700);
  const after = await exportRequest(p2);
  await next.close();
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => k !== "filename" && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  console.log("roundtrip", name, keys.length ? keys.map((k) => `${k}: ${JSON.stringify(before[k])?.slice(0, 160)} -> ${JSON.stringify(after[k])?.slice(0, 160)}`).join(" ; ") : "same request");
}

/** The Export dialog's own request, taken on its way to the server. */
async function exportRequest(page) {
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Type a command…").fill("Export figure…");
  await page.locator(".qz-cmdk-item", { hasText: "Export figure…" }).first().click();
  const view = page.locator('[data-tool-window="figurebuilder"]');
  const dialog = page.getByRole("dialog", { name: /^Export figure/ });
  await view.getByAltText("figure preview").or(dialog).first().waitFor({ timeout: 15_000 });
  const request = page.waitForRequest((r) => r.method() === "POST" && /^\/api\/export\/(figure|figure-page)$/.test(new URL(r.url()).pathname), { timeout: 15_000 });
  request.catch(() => {}); // awaited below; a failed click must not crash the run
  // Its download must be consumed here, or a later save would take it for its own.
  const figure = page.waitForEvent("download", { timeout: 30_000 }).catch(() => null);
  // Stacked and waterfall plots open the quick dialog instead of the preview.
  if (!(await view.count())) {
    await dialog.locator("select").first().selectOption("svg");
    await dialog.getByRole("button", { name: "Export", exact: true }).click();
  } else {
    await view.getByRole("radio", { name: "SVG", exact: true }).click();
    await view.getByRole("button", { name: "Export SVG…", exact: true }).click();
  }
  const sent = await request;
  await figure;
  return { ...sent.postDataJSON(), __path: new URL(sent.url()).pathname };
}

/** Runs in the page. */
function readScreen() {
  const text = (v) => (v == null ? v : String(v));
  const paint = (p, u, i) => text(typeof p === "function" ? p(u, i) : p);
  const plots = window.__qz.plots(document).filter(Boolean).map((u) => ({
    width: u.bbox.width / (u.pxRatio || window.devicePixelRatio),
    height: u.bbox.height / (u.pxRatio || window.devicePixelRatio),
    // `kind` names a custom (`distr: 100`) transform, so the report can compare ranges in its space.
    scales: Object.fromEntries(Object.entries(u.scales).map(([k, s]) => {
      const facts = { min: s.min, max: s.max, distr: s.distr, dir: s.dir };
      if (s.distr !== 100 || !s.fwd) return [k, facts];
      if (s.fwd(50) === 0) return [k, { ...facts, kind: "percent" }];
      if (s.fwd(0.5) === 0) return [k, { ...facts, kind: "fraction" }];
      const offset = 1 / s.fwd(1) - 1; // 1 / (v + offset)
      return [k, Math.abs(s.fwd(2) * (2 + offset) - 1) < 1e-9 ? { ...facts, kind: "reciprocal", offset } : facts];
    })),
    axes: u.axes.map((a) => ({
      scale: a.scale, side: a.side, show: a.show !== false, label: text(typeof a.label === "function" ? a.label(u) : a.label),
      ticks: (a._splits ?? []).map((v, i) => [v, text(a._values?.[i] ?? null)]),
    })),
    series: u.series.slice(1).map((s, j) => ({
      label: text(s.label), show: s.show, scale: s.scale, stroke: paint(s.stroke ?? s._stroke, u, j + 1),
      fill: paint(s.fill, u, j + 1), width: s.width, dash: s.dash ?? null, points: s.points?.show === true || undefined,
      pointSize: s.points?.size, n: (u.data[j + 1] ?? []).filter((v) => v != null).length,
    })),
    xn: u.data[0].length,
  }));
  const all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.trim());
  return {
    plots,
    legend: all(".qzk-legend-label"),
    domTitle: all(".uplot .u-title"),
    status: window.__qz.useApp.getState().status,
  };
}

if (process.argv[2] === "--report") {
  report(process.argv[3], readdirSync, readFileSync);
} else {
  await run(process.argv[2], process.argv[3]);
}
