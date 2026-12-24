// Numeric comparison of the two fact files (see fidelity_audit.mjs).
import { join } from "node:path";

const plain = (s) => String(s ?? "").replace(/−/g, "-").replace(/[\s,  ]/g, "");
const close = (a, b, span) => Math.abs(a - b) <= Math.max(Math.abs(span) * 0.005, 1e-300);

function compareAxis(out, name, scale, lim, sTicks, eTicks) {
  if (!scale) return;
  const span = scale.max - scale.min;
  const [lo, hi] = [...lim].sort((a, b) => a - b);
  if (!close(scale.min, lo, span) || !close(scale.max, hi, span)) out.push(`${name} range screen [${scale.min}, ${scale.max}] export [${lo}, ${hi}]`);
  const s = sTicks.filter(([, t]) => t).map(([, t]) => plain(t));
  const e = eTicks.filter(([, t]) => t).map(([, t]) => plain(t));
  const [a, b] = [new Set(s), new Set(e)];
  if (s.length !== e.length || s.some((t) => !b.has(t)) || e.some((t) => !a.has(t))) out.push(`${name} ticks screen ${JSON.stringify(s)} export ${JSON.stringify(e)}`);
}

export function report(dir, readdirSync, readFileSync) {
  const load = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".screen.json")).sort()) {
    const name = f.slice(0, -".screen.json".length);
    let screen, exp;
    try {
      screen = load(f);
      exp = load(`${name}.export.json`);
    } catch {
      console.log(`== ${name}: missing facts`);
      continue;
    }
    if (exp.error) {
      console.log(`== ${name}: export ${exp.error} ${exp.detail}`);
      continue;
    }
    const out = [];
    const p = screen.plots[0];
    const ax = exp.axes[0];
    if (screen.plots.length === 1) {
      const y = p.axes.find((a) => a.scale === "y");
      const x = p.axes.find((a) => a.scale === "x");
      compareAxis(out, "x", p.scales.x, ax.xlim, x.ticks, ax.xticks);
      compareAxis(out, "y", p.scales.y, ax.ylim, y.ticks, ax.yticks);
      if (p.scales.y2 && exp.axes[1]) compareAxis(out, "y2", p.scales.y2, exp.axes[1].ylim, p.axes.find((a) => a.scale === "y2")?.ticks ?? [], exp.axes[1].yticks);
    } else {
      out.push(`panels screen ${screen.plots.length} export ${exp.axes.length}`);
    }
    const legend = exp.axes.flatMap((a) => a.legend ?? []).concat(exp.figlegends.flat());
    if (plain(screen.legend.join("|")) !== plain(legend.join("|"))) out.push(`legend screen ${JSON.stringify(screen.legend)} export ${JSON.stringify(legend)}`);
    if (exp.warnings) out.push(`warnings ${exp.warnings}`);
    console.log(`== ${name}: ${out.length ? "" : "axes+legend match"}`);
    for (const o of out) console.log("   " + o);
  }
}
