// What the unit of an intensity column says: raw counts, a rate (and how many counts per second one of it is), or a curve that
// is already divided by the beam (R). Counting statistics need the absolute number of counts, so "is it a rate?" is not enough:
// kcps read as cps makes every error bar wrong by the square root of 1000. A unit that is none of these is "other", never
// guessed. Pure, and lazy: Combine scans and the Reflectometry workspace use it.

export interface IntensityUnit {
  /** "ratePer": counts per time and per something else (counts/s/mA). */
  kind: "counts" | "rate" | "ratePer" | "relative" | "percent" | "blank" | "other";
  /** Counts (or counts per second) in one of the unit. */
  factor: number;
}

const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const plain = (unit: string): string =>
  unit.trim()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (run) => "^" + [...run].map((c) => (c === "⁻" ? "-" : String(SUPERSCRIPT.indexOf(c)))).join(""))
    .replace(/[−–]/g, "-")
    .replace(/[()[\]{}]/g, "")
    .replace(/[·*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const SECONDS: Record<string, number> = { s: 1, sec: 1, secs: 1, second: 1, seconds: 1, min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hour: 3600, hours: 3600 };
const TIME = "seconds?|secs?|s|minutes?|mins?|hours?|hr|h";
const PER_TIME = new RegExp(String.raw`^(.*?)\s*(?:(?:/|\bper\b)\s*(${TIME})|(?:^|\s|(?<=[a-z]))(${TIME})\s?\^?-1)$`, "i");
/** "counts/s/mA", "cps per monitor", "counts s^-1 mA^-1": what stands before the last divisor. */
const PER_MORE = /^(.+)\s*(?:(?:\/|\bper\b)\s*[^/]+|\s\S+?\^?-1)$/i;
const COUNT = /^(?:counts?|cts?|cnts?|c|photons?|ph|neutrons?|n|events?|pulses?|clicks?|detector counts?|imp|imps|impulses?)\.?$/i;
const SHORT = /^(k|M|G)?(cps|cpm|cph|hz)$/i;
const PREFIX: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/** A leading multiplier ("10^3 counts", "1e3 cps", "x1000 counts") and the rest. */
function multiplier(text: string): [number, string] {
  const m = /^[x×]?\s*(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?:\^([+-]?\d+))?(?:\s+|(?=[a-z/]))/i.exec(text);
  if (!m || /^1\s*\//.test(text)) return [1, text];
  const v = Number(m[1]);
  return [m[2] === undefined ? v : v ** Number(m[2]), text.slice(m[0].length).replace(/^[x×]\s*/, "").trim()];
}

/** The counting noun with its prefix ("kcounts", "Mcts"): its factor, or null when it is not one. */
function counting(noun: string): number | null {
  if (COUNT.test(noun)) return 1;
  const p = /^(k|K|M|G)\s?(.+)$/.exec(noun);
  return p && COUNT.test(p[2]) ? PREFIX[p[1]] : null;
}

export function intensityUnit(unit: string): IntensityUnit {
  const text = plain(unit);
  if (text === "") return { kind: "blank", factor: 1 };
  if (/^(?:%|percent|per cent)$/i.test(text)) return { kind: "percent", factor: 1 };
  if (/^(?:r|1|norm\.?|normali[sz]ed)$/i.test(text)) return { kind: "relative", factor: 1 };
  if (/^(?:count )?rate$/i.test(text)) return { kind: "rate", factor: 1 };
  const [times, rest] = multiplier(text);
  const short = SHORT.exec(rest);
  if (short) {
    const per = { cps: 1, hz: 1, cpm: 60, cph: 3600 }[short[2].toLowerCase()] ?? 1;
    // "mcps" is written for Mcps; "mHz" really is a thousandth.
    const p = short[1] === undefined ? 1 : short[1] === "m" ? (/hz/i.test(short[2]) ? 1e-3 : 1e6) : PREFIX[short[1]] ?? 1e9;
    return { kind: "rate", factor: (times * p) / per };
  }
  const timed = PER_TIME.exec(rest);
  if (timed) {
    const noun = timed[1].trim();
    const c = noun === "" || noun === "1" ? 1 : counting(noun);
    if (c !== null) return { kind: "rate", factor: (times * c) / SECONDS[(timed[2] ?? timed[3]).toLowerCase()] };
  }
  const further = PER_MORE.exec(rest);
  if (further && ["rate", "ratePer"].includes(intensityUnit(further[1]).kind)) return { kind: "ratePer", factor: 1 };
  if (timed) return { kind: "other", factor: 1 };
  const c = counting(rest);
  return c === null ? { kind: "other", factor: 1 } : { kind: "counts", factor: times * c };
}
