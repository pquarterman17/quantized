// Numeric comparison of the two fact files (see fidelity_audit.mjs).
import { join } from "node:path";

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const plain = (s) => String(s ?? "")
  .replace(/\$\\mathdefault\{10\^\{(-?\d+)\}\}\$/, (_, e) => "10" + [...e].map((c) => (c === "-" ? "⁻" : SUP[+c])).join(""))
  .replace(/\$\\mathdefault\{([^{}]*)\}\$/, "$1")
  .replace(/^10⁰$/, "1").replace(/^10¹$/, "10")
  .replace(/−/g, "-").replace(/[\s,\u2009\u202f]/g, "");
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
    // Axis titles, and each drawn series' colour, in order.
    for (const [key, at] of [["x", "xlabel"], ["y", "ylabel"]]) {
      const a = p.axes.find((q) => q.scale === key);
      if (a?.label && !/[\\$]/.test(a.label) && plain(a.label) !== plain(ax[at])) out.push(`${key} title screen ${a.label} export ${ax[at]}`);
    }
    const oklch = (L, C, H) => {
      const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
      const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
      const gam = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
      return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam);
    };
    const near = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 6);
    const hex = (c) => {
      const o = /oklch\(([\d.]+)(%?) ([\d.]+) ([\d.]+)/.exec(c ?? "");
      if (o) return "#" + oklch(o[2] ? +o[1] / 100 : +o[1], +o[3], +o[4]).map((v) => v.toString(16).padStart(2, "0")).join("");
      const m = /rgba?\((\d+), *(\d+), *(\d+)/.exec(c ?? "");
      return m ? "#" + m.slice(1).map((v) => (+v).toString(16).padStart(2, "0")).join("") : String(c).toLowerCase();
    };
    const lines = exp.axes.flatMap((a) => a.lines.filter((l) => !l.label.startsWith("_") && l.visible));
    for (const s of p.series.filter((s) => s.show && s.label)) {
      const l = lines.find((l) => s.label.startsWith(l.label) || l.label.startsWith(s.label));
      if (!l) out.push(`series "${s.label}" not found as an exported line`);
      else if (s.stroke && s.width && !near(hex(s.stroke), l.color)) out.push(`series "${s.label}" colour screen ${hex(s.stroke)} export ${l.color}`);
    }
    const legend = exp.axes.flatMap((a) => a.legend ?? []).concat(exp.figlegends.flat());
    if (plain(screen.legend.join("|")) !== plain(legend.join("|"))) out.push(`legend screen ${JSON.stringify(screen.legend)} export ${JSON.stringify(legend)}`);
    if (exp.warnings) out.push(`warnings ${exp.warnings}`);
    console.log(`== ${name}: ${out.length ? "" : "axes+legend match"}`);
    for (const o of out) console.log("   " + o);
  }
}
