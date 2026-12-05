// node gallery.mjs <port> <tag> <w> <h>   native figures x detector. ONLY=a,b to restrict.
import { open, HERE } from "./audlib.mjs"; import { analyze, table } from "./detect.mjs"; import fs from "node:fs";
const [, , port, tag, w = "1600", h = "1050"] = process.argv;
process.env.VW = w; process.env.VH = h;
const S = (f) => `window.__qz.useApp.setState(${f})`;
const LONG = "Book7: Nuclear, Book2: Nuclear, Book6: Nuclear (10⁻⁶ Å⁻²)";
const entries = [
  ["xy", "dt.csv", ""],
  ["xy_long", "dt.csv", S(`{plotTitle:"A rather long plot title that goes on and on across the page", xAxisLabel:"Temperature of the sample holder during the measurement (K)", yAxisLabel:${JSON.stringify(LONG)}}`)],
  ["xy_logy", "dt.csv", S(`{yScale:"log", yKeys:[1]}`)],
  ["xy_y2", "dt.csv", S(`{yKeys:[0], y2Keys:[1], y2AxisLabel:${JSON.stringify(LONG)}, yAxisLabel:${JSON.stringify(LONG)}}`)],
  ["xy_bigfont", "dt.csv", S(`{plotTitle:"Big", titleFont:{size:30}, axisLabelStyles:{x:{size:24},y:{size:24}}, legendFont:{size:22}}`)],
  ["xy_legend_long", "dt.csv", S(`{seriesLabels:{0:"A very long legend label for the first channel", 1:"Another quite long legend entry (units)"}}`)],
  ["waterfall", "dt.csv", `window.__qz.useApp.getState().setWaterfall(0.1)`],
  ["stack", "dt.csv", `window.__qz.useApp.getState().setStackMode(true)`],
  ["inset", "dt.csv", `window.__qz.useApp.getState().setInsetMode(true)`],
  ["polar", "dt.csv", `window.__qz.useApp.getState().setPolarMode(true)`],
  ["radar", "dt.csv", S(`{polarMode:true, chart:{kind:"radar"}}`)],
  ["smith", "dt.csv", S(`{polarMode:true, chart:{kind:"smith"}}`)],
  ...["box", "violin", "qq", "histogram", "bar", "strip", "cdf", "marginal", "ridgeline", "sideviolin", "paired", "lollipop", "pareto"].map((m) => ["stat_" + m, "dt.csv", S(`{statMode:true, statPicks:{mode:"${m}"}}`)]),
  ["map", "grid.csv", `window.__qz.useApp.getState().setStageTab("map")`],
  ["dates", "dates.csv", ""],
];
const RESET = S(`{statMode:false,polarMode:false,chart:undefined,stageTab:"plot",statPicks:{},waterfall:0,stackMode:false,insetMode:false,yScale:"linear",plotTitle:"",xAxisLabel:"",yAxisLabel:"",y2Keys:null,yKeys:null,seriesLabels:{},y2AxisLabel:"",titleFont:undefined,legendFont:undefined,axisLabelStyles:{}}`);
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const rows = []; let cur = null, ses = null;
for (const [name, csv, fn] of entries) {
  if (only && !only.includes(name)) continue;
  try {
    if (!ses || cur !== csv) { await ses?.browser.close(); ses = await open(+port, csv); cur = csv; }
    const { page } = ses;
    await page.evaluate(RESET); await page.waitForTimeout(400);
    if (fn) await page.evaluate(fn);
    await page.waitForTimeout(name === "map" ? 2500 : 1400);
    const col = await page.evaluate(() => window.__txtCollect());
    const f = analyze(col);
    rows.push({ fig: "native:" + name + "@" + w, kind: name.split("_")[0], n: f.length, f });
    if ((f.length || process.env.SHOTS === "all") && process.env.SHOTS) await page.screenshot({ path: `${HERE}shots/${tag}_${name}_${w}.png` });
    console.log(name, JSON.stringify(table(f)));
  } catch (e) { console.log(name, "ERR", String(e).slice(0, 120)); ses = null; }
}
await ses?.browser.close();
fs.writeFileSync(`${HERE}res/${tag}_${w}.json`, JSON.stringify(rows));
