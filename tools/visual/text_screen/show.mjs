import fs from "node:fs";
const [, , f, name] = process.argv;
for (const r of JSON.parse(fs.readFileSync(f))) if (!name || r.fig.endsWith(":" + name)) { console.log(r.fig, r.kind); for (const x of r.f) console.log("  ", x.kind, JSON.stringify(x.a), x.b ? JSON.stringify(x.b) : "", x.pt, x.at, x.box.join(",")); }
