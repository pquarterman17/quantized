// Browser-side timings of the everyday journeys in the BUILT app (real `qz`
// server, real Chromium). Companion of tools/baselines/journeys.py; data is
// generated in the page or under tools/baselines/out (gitignored).
//
//   cd frontend && npm ci && npm run build
//   cd tools/bench && node journeys.mjs [--only library,memory] [--profile library]
//
// `--profile <name>` writes a CPU profile summary (self time by function) for
// that journey; build with `npx vite build --minify false` for readable names.
// Playwright is resolved from tools/bench, frontend or the global install.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";

import { REPO_ROOT, killTree, parseArgs, waitForServer } from "../visual/origin_shared.mjs";
import {
  gotoHarness,
  importFilesViaPalette,
  measureGestureLatencies,
  median,
  p95,
  waitForCanvasPaint,
} from "./envelope-lib.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const args = parseArgs(process.argv.slice(2));
const PORT = Number(args.port || 8943);
const BASE = `http://127.0.0.1:${PORT}`;
const ONLY = args.only ? String(args.only).split(",") : null;
const DATA = join(REPO_ROOT, "tools", "baselines", "out");

const out = (name, value) => console.log(`${name.padEnd(44)} ${value}`);
const ms = (v) => `${v.toFixed(0)} ms`;
const mb = (v) => `${(v / 1e6).toFixed(1)} MB`;

async function heap(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const get = (n) => metrics.find((m) => m.name === n)?.value ?? 0;
  return { heap: get("JSHeapUsedSize"), nodes: get("Nodes"), listeners: get("JSEventListeners") };
}

/** Time `fn` (run in the page) through two animation frames, with long tasks. */
async function timed(page, fn, arg) {
  return page.evaluate(
    async ([src, a]) => {
      const tasks = [];
      const obs = new PerformanceObserver((l) => tasks.push(...l.getEntries().map((e) => e.duration)));
      obs.observe({ entryTypes: ["longtask"] });
      const t0 = performance.now();
      await (0, eval)(src)(a);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const total = performance.now() - t0;
      await new Promise((r) => setTimeout(r, 0));
      // Entries not yet delivered to the callback are lost on disconnect: take them first.
      tasks.push(...obs.takeRecords().map((e) => e.duration));
      obs.disconnect();
      return { total, longest: Math.max(0, ...tasks) };
    },
    [fn.toString(), arg],
  );
}

const line = (name, t) => out(name, `${ms(t.total)} (longest task ${ms(t.longest)})`);

async function profiled(cdp, name, fn) {
  if (args.profile !== name) return fn();
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  await fn();
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame;
    const key = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  console.log(`--- cpu profile: ${name} ---`);
  for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 30)) out(`  ${v.toFixed(0)} ms`, k);
}

/** Add `count` synthetic datasets of `rows` x `cols` through the real store action. */
const addSynthetic = ({ count, rows, cols, prefix }) => {
  const { useApp } = window.__qz;
  for (let k = 0; k < count; k++) {
    const time = Array.from({ length: rows }, (_, i) => i * 0.01);
    const values = time.map((t) => Array.from({ length: cols }, (_, c) => Math.sin(t * (c + 1)) + k));
    const labels = Array.from({ length: cols }, (_, c) => `y${c + 1}`);
    useApp.getState().addDataset({
      id: `${prefix}-${k}`,
      name: `${prefix} sample ${k}.csv`,
      data: { time, values, labels, units: labels.map(() => "V"), metadata: {} },
    });
  }
};

const journeys = {
  async coldstart({ browser }) {
    for (let i = 0; i < 2; i++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      let js = 0;
      page.on("response", async (r) => {
        if (r.url().endsWith(".js")) js += (await r.body().catch(() => Buffer.alloc(0))).length;
      });
      const t0 = Date.now();
      await gotoHarness(page, BASE);
      const tti = Date.now() - t0;
      const paint = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime);
      out(`coldstart run ${i + 1}: interactive`, `${ms(tti)}  FCP ${ms(paint ?? 0)}  JS ${mb(js)}`);
      await page.close();
    }
  },

  async plot({ page, cdp }) {
    for (const [name, label] of [["csv_1e5x8", "1e5x8"], ["csv_1e6x8", "1e6x8"]]) {
      await gotoHarness(page, BASE);
      await page.evaluate(() => window.__qz.useApp.getState().removeAll?.());
      const t0 = Date.now();
      await importFilesViaPalette(page, [join(DATA, `${name}.csv`)]);
      await page.waitForFunction(() => window.__qz.useApp.getState().datasets.length > 0, null, { timeout: 180000 });
      out(`import ${label}: dataset in store`, ms(Date.now() - t0));
      await waitForCanvasPaint(page, 180000);
      out(`import ${label}: first paint`, ms(Date.now() - t0));
      await page.waitForTimeout(1500);
      const { panLatencies: pan, zoomLatencies: zoom } = await measureGestureLatencies(page);
      out(`plot ${label}: pan median/p95`, `${ms(median(pan))} / ${ms(p95(pan))}`);
      out(`plot ${label}: zoom median/p95`, `${ms(median(zoom))} / ${ms(p95(zoom))}`);
      // The autosave the gestures set off holds its text (about 7 MB at 100,000 x 8) until written.
      await page.waitForTimeout(12000);
      out(`plot ${label}: heap`, mb((await heap(cdp)).heap));
      await profiled(cdp, "plot", async () => {
        line(`plot ${label}: replot (y log toggle)`, await timed(page, async () => {
          window.__qz.useApp.setState({ yScale: "log" });
          await new Promise((r) => setTimeout(r, 0));
        }));
      });
    }
  },

  async library({ page, cdp }) {
    for (const count of [100, 1000]) {
      await gotoHarness(page, BASE);
      await profiled(cdp, "library", async () => {
        line(`library ${count}: add one by one`, await timed(page, addSynthetic, { count, rows: 200, cols: 4, prefix: "lib" }));
        const t = [];
        for (let i = 0; i < 10; i++) {
          t.push((await timed(page, (k) => window.__qz.useApp.getState().setActive(`lib-${k}`), i * 7)).total);
        }
        out(`library ${count}: select median/max`, `${ms(median(t))} / ${ms(Math.max(...t))}`);
      });
      out(`library ${count}: DOM nodes`, String((await heap(cdp)).nodes));
      const box = await page.locator(".qzk-library").first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const scroll = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        await page.mouse.wheel(0, i % 2 ? -300 : 600);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        scroll.push(Date.now() - t0);
      }
      out(`library ${count}: scroll median/p95`, `${ms(median(scroll))} / ${ms(p95(scroll))}`);
      const search = page.locator(".qzk-library input").first();
      if (await search.count()) {
        const t0 = Date.now();
        await search.pressSequentially("sample 77", { delay: 0 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        out(`library ${count}: type 9-char search`, ms(Date.now() - t0));
        await search.fill("");
      }
    }
  },

  async worksheet({ page, cdp }) {
    await gotoHarness(page, BASE);
    await page.evaluate(addSynthetic, { count: 1, rows: 1_000_000, cols: 7, prefix: "ws" });
    await page.waitForTimeout(3000);
    const h0 = (await heap(cdp)).heap;
    line("worksheet 1e6: open", await timed(page, async () => {
      window.__qz.useApp.setState({ worksheetId: "ws-0", selectedIds: ["ws-0"], stageTab: "worksheet" });
      for (let i = 0; i < 2000 && !document.querySelector(".qzk-grid-row .qzk-grid-cell"); i++) await new Promise((r) => setTimeout(r, 10));
      if (!document.querySelector(".qzk-grid-cell")) throw new Error("worksheet did not mount");
    }));
    await profiled(cdp, "worksheet", async () => {
      for (let i = 0; i < 5; i++) {
        line(`worksheet 1e6: edit cell ${i + 1}`, await timed(page, (k) => window.__qz.useApp.getState().setCellValue("ws-0", 500 + k, 0, 42 + k), i));
      }
      line("worksheet 1e6: undo", await timed(page, () => window.__qz.useApp.getState().undo()));
      line("worksheet 1e6: redo", await timed(page, () => window.__qz.useApp.getState().redo()));
    });
    const box = await page.locator(".qzk-grid-row").nth(5).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y);
    const scroll = [];
    for (let i = 0; i < 10; i++) {
      const t0 = Date.now();
      await page.mouse.wheel(0, i % 2 ? -300 : 4000);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      scroll.push(Date.now() - t0);
    }
    out("worksheet 1e6: scroll median/p95", `${ms(median(scroll))} / ${ms(p95(scroll))}`);
    const h1 = (await heap(cdp)).heap;
    out("worksheet 1e6: heap before / after 5 edits", `${mb(h0)} / ${mb(h1)}`);
  },

  async workspace({ page, cdp }) {
    await gotoHarness(page, BASE);
    await page.evaluate(addSynthetic, { count: 100, rows: 5000, cols: 4, prefix: "wk" });
    await page.waitForTimeout(2500);
    await profiled(cdp, "workspace", async () => {
      const saved = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const create = URL.createObjectURL.bind(URL);
            const click = HTMLAnchorElement.prototype.click;
            delete window.showSaveFilePicker; // headless: take the download path
            window.showSaveFilePicker = undefined;
            const t0 = performance.now();
            URL.createObjectURL = (blob) => {
              URL.createObjectURL = create;
              HTMLAnchorElement.prototype.click = click;
              resolve({ ms: performance.now() - t0, size: blob.size });
              return "blob:suppressed";
            };
            HTMLAnchorElement.prototype.click = () => undefined;
            window.__qz.useApp.getState().saveWorkspaceToFile();
          }),
      );
      out("workspace 100x5000x4: save", `${ms(saved.ms)}  ${mb(saved.size)}`);
      for (let i = 0; i < 3; i++) {
        line("workspace: rename one (autosave follows)", await timed(page, async (k) => {
          window.__qz.useApp.getState().renameDataset(`wk-${k}`, `renamed ${k}`);
          await new Promise((r) => setTimeout(r, 1600));
        }, i));
      }
    });
  },

  async memory({ page, cdp }) {
    await gotoHarness(page, BASE);
    const cycle = async (n) => {
      for (let i = 0; i < n; i++) {
        await page.evaluate(addSynthetic, { count: 1, rows: 100_000, cols: 4, prefix: `mem${Date.now()}` });
        await page.evaluate(async () => {
          const s = window.__qz.useApp.getState();
          const id = s.datasets[s.datasets.length - 1].id;
          const win = s.createWindow(id);
          await new Promise((r) => setTimeout(r, 250));
          window.__qz.useApp.getState().closeWindow(win);
          window.__qz.useApp.getState().removeDatasets([id]);
          await new Promise((r) => setTimeout(r, 50));
        });
      }
      await page.waitForTimeout(1500);
      return heap(cdp);
    };
    for (let round = 0; round < 5; round++) {
      const m = await cycle(20);
      out(`memory: after ${(round + 1) * 20} open/close cycles`, `heap ${mb(m.heap)} nodes ${m.nodes} listeners ${m.listeners}`);
    }
  },
};

const server = spawn("uv", ["run", "qz", "--no-browser", "--port", String(PORT)], { cwd: REPO_ROOT, stdio: "ignore", detached: true });
try {
  await waitForServer(`${BASE}/api/health`, 60000);
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(journeys)) {
    if (ONLY && !ONLY.includes(name)) continue;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    try {
      await run({ browser, page, cdp });
    } catch (e) {
      out(`${name}: FAILED`, String(e).split("\n")[0]);
    }
    await page.close();
  }
  await browser.close();
} finally {
  killTree(server);
}
