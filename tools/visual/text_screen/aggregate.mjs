// node aggregate.mjs [res files...] : counts per cause over every result file (figures, figures with a finding, findings)
import fs from "node:fs";
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync((process.env.TEXT_SCREEN_OUT ?? "out") + "/res").filter((f) => f.endsWith(".json")).map((f) => (process.env.TEXT_SCREEN_OUT ?? "out") + "/res/" + f);
export const cause = (f) => {
  if (f.kind === "frame") return f.at === "dom" ? "legend-in-panel crosses its frame (panel legends)" : "label crosses a plot frame";
  if (f.kind === "text-legend") return "legend box over other text";
  if (f.kind === "cut") return /\bedge/.test(f.at) ? "text cut at canvas/window edge" : "text cut by its clip";
  const [a, b] = f.at.split("/");
  if (a === "dom" || b === "dom") return "text on legend/DOM text";
  return a === b ? "texts on each other, same canvas" : "texts on each other, neighbouring panels";
};
const by = {}; let figs = 0, bad = 0, all = 0;
for (const fl of files) for (const r of JSON.parse(fs.readFileSync(fl))) {
  figs++; if (r.f.length) bad++;
  for (const f of r.f) { const c = cause(f); (by[c] ??= { n: 0, figs: new Set() }); by[c].n++; by[c].figs.add(r.fig); all++; }
}
console.log(`figures ${figs}, with a finding ${bad}, findings ${all}`);
for (const [c, v] of Object.entries(by).sort((a, b) => b[1].n - a[1].n)) console.log(String(v.n).padStart(4), String(v.figs.size).padStart(3), c);
