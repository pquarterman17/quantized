// node origin.mjs <port> <file.opj> <tag> [width height]   : every graph of a project, detector findings per graph
import { open, HERE } from "./audlib.mjs"; import { analyze, table } from "./detect.mjs"; import fs from "node:fs";
const [, , port, file, tag, w = "1400", h = "900"] = process.argv;
process.env.VW = w; process.env.VH = h;
const { browser, page } = await open(+port, (process.env.TEST_DATA ?? "../test-data") + "/origin/" + file);
await page.waitForTimeout(6000);
const figs = await page.evaluate(() => { const s = window.__qz.useApp.getState(); const seen = new Map(); for (const e of s.originFigures) { const n = e.figure.name; const c = seen.get(n); if (!c || (e.figure.layer ?? 1) < (c.layer ?? 1)) seen.set(n, { id: e.id, name: n, layer: e.figure.layer ?? 1 }); } return [...seen.values()]; });
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const rows = [];
for (const f of figs) {
  if (only && !only.includes(f.name)) continue;
  try {
    await page.evaluate((id) => window.__qz.useApp.getState().applyOriginFigure(id), f.id);
    await page.waitForTimeout(2500);
    const col = await page.evaluate(() => window.__txtCollect());
    const fs_ = analyze(col);
    const kind = await page.evaluate(() => { const s = window.__qz.useApp.getState(); const p = window.__qz.spatialPanelsOf(s.composition) ?? []; return (s.polarMode ? "polar" : s.statMode ? "stat" : p.length > 1 ? "page" + p.length : "xy"); });
    rows.push({ fig: file + ":" + f.name, kind, n: fs_.length, f: fs_ });
    if (fs_.length && process.env.SHOTS) await page.screenshot({ path: `${HERE}shots/${tag}_${f.name}.png` });
    console.log(f.name, kind, JSON.stringify(table(fs_)));
  } catch (e) { console.log(f.name, "ERR", String(e).slice(0, 120)); }
}
fs.writeFileSync(`${HERE}res/${tag}_${w}.json`, JSON.stringify(rows));
await browser.close();
