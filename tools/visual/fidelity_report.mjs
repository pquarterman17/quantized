// Numeric comparison of the two fact files (see fidelity_audit.mjs).
import { join } from "node:path";

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const plain = (s) => String(s ?? "")
  .replace(/\$\\mathdefault\{10\^\{(-?\d+)\}\}\$/, (_, e) => "10" + [...e].map((c) => (c === "-" ? "⁻" : SUP[+c])).join(""))
  .replace(/\$\\mathdefault\{([^{}]*)\}\$/, "$1")
  .replace(/^10⁰$/, "1").replace(/^10¹$/, "10")
  .replace(/−/g, "-").replace(/[\s,\u2009\u202f]/g, "");
// Where a value sits along an axis, in the space the axis is linear in. A range is
// compared there: 0.5 % of the LINEAR span hides decades at the low end of a log
// or reciprocal axis. `scale.kind` / `scale.offset` come from fidelity_audit.mjs.
function position(scale) {
  if (scale.distr === 3) return Math.log10;
  if (scale.kind === "reciprocal") return (v) => 1 / (v + scale.offset);
  if (scale.kind === "percent") return (v) => probit(v / 100);
  if (scale.kind === "fraction") return probit;
  return (v) => v;
}

// The inverse standard normal CDF (Acklam's rational approximation).
function probit(p) {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572, 1];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416, 1];
  const poly = (k, x) => k.reduce((r, v) => r * x + v, 0);
  if (p < 0.02425) return poly(c, Math.sqrt(-2 * Math.log(p))) / poly(d, Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -probit(1 - p);
  const q = p - 0.5;
  return (q * poly(a, q * q)) / poly(b, q * q);
}

export function rangeMatches(scale, lim) {
  const at = position(scale);
  const screen = [at(scale.min), at(scale.max)].sort((a, b) => a - b);
  const exported = lim.map(at).sort((a, b) => a - b);
  const tolerance = Math.max((screen[1] - screen[0]) * 0.005, 1e-300);
  return screen.every((v, i) => Math.abs(v - exported[i]) <= tolerance);
}

/** A date or clock axis: the same tick MARKS, the same text wherever both label one, and the same ticks
 *  labelled. The export page is smaller than the window and may label others; that is a known difference,
 *  reported as one ("x labels screen 6/6 export 3/6"), never a match. */
export function compareMarks(out, name, sTicks, eTicks) {
  const at = (ticks) => ticks.map(([v]) => Math.round(v * 1000) / 1000);
  const [s, e] = [at(sTicks), at(eTicks)];
  if (s.length !== e.length || s.some((v, i) => v !== e[i])) return out.push(`${name} tick marks screen ${JSON.stringify(s)} export ${JSON.stringify(e)}`);
  const bad = sTicks.filter(([, t], i) => t && eTicks[i][1] && plain(t) !== plain(eTicks[i][1]));
  if (bad.length) out.push(`${name} tick text differs at ${JSON.stringify(bad)}`);
  if (sTicks.some(([, t], i) => !!t !== !!eTicks[i][1])) {
    const count = (ticks) => `${ticks.filter(([, t]) => t).length}/${ticks.length}`;
    out.push(`${name} labels screen ${count(sTicks)} export ${count(eTicks)}`);
  }
}

export function compareAxis(out, name, scale, lim, sTicks, eTicks) {
  if (!scale) return;
  const [lo, hi] = [...lim].sort((a, b) => a - b);
  if (!rangeMatches(scale, lim)) out.push(`${name} range screen [${scale.min}, ${scale.max}] export [${lo}, ${hi}]`);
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
      if (/^(date|clock)-(?!y$)/.test(name)) {
        if (!rangeMatches(p.scales.x, ax.xlim)) out.push(`x range screen [${p.scales.x.min}, ${p.scales.x.max}] export ${JSON.stringify(ax.xlim)}`);
        compareMarks(out, "x", x.ticks, ax.xticks);
      } else compareAxis(out, "x", p.scales.x, ax.xlim, x.ticks, ax.xticks);
      if (name === "date-y") {
        if (!rangeMatches(p.scales.y, ax.ylim)) out.push(`y range screen [${p.scales.y.min}, ${p.scales.y.max}] export ${JSON.stringify(ax.ylim)}`);
        compareMarks(out, "y", y.ticks, ax.yticks);
      } else compareAxis(out, "y", p.scales.y, ax.ylim, y.ticks, ax.yticks);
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
    const note = /hidden on the log axis/.test(screen.status ?? "") ? screen.status : "";
    const said = exp.warnings ? JSON.parse(exp.warnings) : [];
    if (note && !said.includes(note)) out.push(`log notice screen ${JSON.stringify(note)} export ${JSON.stringify(said)}`);
    const rest = said.filter((w) => w !== note);
    if (rest.length) out.push(`warnings ${JSON.stringify(rest)}`);
    console.log(`== ${name}: ${out.length ? "" : "axes+legend match"}`);
    for (const o of out) console.log("   " + o);
  }
}
