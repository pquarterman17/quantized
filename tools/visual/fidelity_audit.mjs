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
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await context.addInitScript(() => {
    delete window.showSaveFilePicker;
    localStorage.setItem("qz.panelPrefs", JSON.stringify({ left: "docked", right: "docked", look: "quiet" }));
  });
  // The server's prefs file must not carry state between runs.
  await context.route("**/api/prefs", (r) => r.abort());
  for (const c of CASES.filter((c) => !filter || new RegExp(filter).test(c.name))) {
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
      console.log("ok", c.name, errors.join("; "));
    } catch (e) {
      const why = await page.locator('[data-tool-window="figurebuilder"], .qz-toast').allInnerTexts().catch(() => []);
      console.log("FAIL", c.name, String(e).split("\n")[0], errors.join("; "), why.join(" | ").replace(/\s+/g, " ").slice(-300));
    }
    await page.close();
  }
  await browser.close();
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
  // Stacked and waterfall plots open the quick dialog instead of the preview.
  if (!(await view.count())) {
    await dialog.locator("select").first().selectOption("svg");
    await dialog.getByRole("button", { name: "Export", exact: true }).click();
  } else {
    await view.getByRole("radio", { name: "SVG", exact: true }).click();
    await view.getByRole("button", { name: "Export SVG…", exact: true }).click();
  }
  const sent = await request;
  return { ...sent.postDataJSON(), __path: new URL(sent.url()).pathname };
}

/** Runs in the page. */
function readScreen() {
  const text = (v) => (v == null ? v : String(v));
  const paint = (p, u, i) => text(typeof p === "function" ? p(u, i) : p);
  const plots = window.__qz.plots(document).filter(Boolean).map((u) => ({
    width: u.bbox.width / (u.pxRatio || window.devicePixelRatio),
    height: u.bbox.height / (u.pxRatio || window.devicePixelRatio),
    scales: Object.fromEntries(Object.entries(u.scales).map(([k, s]) => [k, { min: s.min, max: s.max, distr: s.distr, dir: s.dir }])),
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
  };
}

if (process.argv[2] === "--report") {
  report(process.argv[3], readdirSync, readFileSync);
} else {
  await run(process.argv[2], process.argv[3]);
}
