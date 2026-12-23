// The backend's checks in plain words: one short line each, the detail on hover.
// Pure; the backend's ids and statistics never reach the screen.

import type { ReflMapCheck, ReflMapDetails } from "../../../lib/api/reflMap";

/** "note" is information: a neutral mark, never counted as a problem. */
export type Status = ReflMapCheck["status"] | "note";
export interface CheckLine { id: string; status: Status; text: string; hover: string }
export interface CheckReport { verdict: "ok" | "check" | "fail"; headline: string; lines: CheckLine[] }

export interface CheckContext { deadTime: boolean; footprint: boolean; intensityTag: string }

const n = (v: unknown): number => (typeof v === "number" ? v : 0);
const pct = (v: number): string => `${(100 * v).toFixed(Math.abs(v) < 0.1 ? 1 : 0)} %`;
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const count = (k: number, one: string, many = `${one}s`): string => `${k} ${k === 1 ? one : many}`;

/** "17,000": a rate to two figures. */
const rateText = (v: number): string => Number(v.toPrecision(2)).toLocaleString("en-US");

/** Above this rate (counts per second in one channel) a missing dead time is a problem. */
const HIGH_RATE = 5e4;

/** The map cannot show what the detector missed: without a dead time, a modest rate is stated, not cleared. */
function deadTimeNote(c: ReflMapCheck, ctx: CheckContext): CheckLine | null {
  const rate = n(rec(c.value).max_channel_rate);
  if (c.id !== "count_rate" || c.status !== "ok" || ctx.deadTime || rate > HIGH_RATE) return null;
  return { id: c.id, status: "note", text: `Brightest channel ${rateText(rate)} counts/s, dead time not given`, hover: `A dead time of 1 µs would lose ${pct(rate * 1e-6)} there, and the map cannot show it.` };
}

/** Text and hover of one backend check; null for an id this build does not know. */
function line(c: ReflMapCheck, ctx: CheckContext, nAngles: number): [string, string] | null {
  const v = rec(c.value);
  const ok = c.status === "ok";
  switch (c.id) {
    case "ridge_everywhere": {
      const counts = `${count(n(v.left_out), "angle")} of ${nAngles} left out; the beam is off the band centre at ${n(v.off_centre)}.`;
      if (ok) return ["The beam stays in the band", counts];
      return [n(v.off_centre) ? "The beam leaves the band at some angles" : "Many angles could not be used", counts];
    }
    case "offset_constant":
      return [ok ? "The angle offset is steady" : "The angle offset changes with angle",
        `The beam moves ${Math.abs(n(v.change_over_range_deg)).toFixed(4)}° of 2θ over the scan${ok ? "." : "; the sample may be bent or tilted (try Follow a bent sample under More)."}`];
    case "width_constant":
      return [ok ? "The beam width is steady" : "The beam width changes with angle",
        `It changes by ${pct(n(v.relative_change_over_range))} over the scan${ok ? "." : ", so one resolution does not fit every angle."}`];
    case "angle_offset": {
      const why = [v.lopsided ? "The beam profile is lopsided." : "", v.bent ? "The beam changes with angle, as on a bent sample." : ""].filter(Boolean).join(" ");
      return ["The angle offset may be off by more than its error", `${why} Fit the angle offset with wide limits and check the SLD against a known value.`];
    }
    case "band_wide_enough":
      return [ok ? "The band is wide enough" : "The curve depends on the band width",
        `With the band 0.7 and 1.5 times as wide the curve changes by ${pct(n(rec(v["0.7"]).median_change))} and ${pct(n(rec(v["1.5"]).median_change))}.`];
    case "background_sides_agree":
      return [ok ? "Background matches on both sides" : "Background differs left and right",
        `The two sides differ clearly at ${pct(n(v.fraction_different))} of the angles. Drag the windows away from streaks or peaks.`];
    case "count_rate": {
      const rate = n(v.max_channel_rate);
      const at = `The brightest channel counts ${rateText(rate)} per second.`;
      if (!ctx.deadTime && rate > HIGH_RATE) return ["High count rate and no dead time given", `${at} The map cannot show how many counts the detector missed; enter its dead time.`];
      if (ok) return ["Counts corrected for dead time", at];
      if (ctx.intensityTag === "intensities") return ["The file holds corrected intensities", `${at} Any attenuator correction is already in them.`];
      return ["Large dead-time correction", `${at} The correction is more than 10 % there.`];
    }
    case "channels": {
      const bad = Array.isArray(v.channels) ? (v.channels as { channel: number; kind: string }[]) : [];
      const unsure = Array.isArray(v.unsure) ? (v.unsure as number[]) : [];
      const list = bad.map((b) => `${b.channel} ${b.kind}`).join(", ");
      if (ok) return ["No bad detector channels", "No channel looked dead or hot."];
      if (c.status === "fail") return ["A bad channel sits on the beam", `Left out: ${list}. About ${pct(n(v.missing_share))} of the beam had to be guessed, so R and the offset can be wrong.`];
      if (!bad.length && unsure.length) return ["A detector channel may be hot", `Channel ${unsure.join(", ")} cannot be told apart from the beam and was kept.`];
      return [`${count(bad.length, "bad channel")} left out`, `Channel ${list}.${n(v.filled_angles) ? " Where one sat in the band its share was estimated." : ""}`];
    }
    case "direct_beam":
      return c.value
        ? ["Direct beam masked", `A direct-beam spike near 2θ = ${n(v.two_theta_deg).toFixed(3)}° was left out.`]
        : ["No direct-beam spike", "None was found in the strips."];
    case "resolution":
      if (v.source === "none") return ["No Q resolution (dQ is empty)", "Give the spread of the incident angle under More."];
      if (ok) return ["Q resolution is known", v.source === "ridge" ? "Taken from the width of the beam in the map." : v.source === "slits" ? "Taken from the divergence slit." : "Taken from the angle spread you gave."];
      return typeof v.spread === "number" && v.spread > 0.15
        ? ["Q resolution varies between angles", `The beam width varies by ${pct(v.spread)}; dQ uses the middle value.`]
        : ["The beam is narrower than a channel", "dQ is the limit one channel sets; the real resolution may be better."];
    case "layout":
      return ["Built from 2θ-ω scans", "Each point joins slightly different sample angles; error bars below about 1° may be too small."];
    default:
      return null;
  }
}

const RANK: Record<Status, number> = { fail: 0, warn: 1, note: 2, ok: 3 };

/** The list, problems first, and the one-line verdict. Null while the checks are not in. */
export function checkReport(details: ReflMapDetails, ctx: CheckContext): CheckReport | null {
  if (!details.checks) return null;
  const lines: CheckLine[] = [];
  for (const c of details.checks.checks) {
    const note = deadTimeNote(c, ctx);
    if (note) {
      lines.push(note);
      continue;
    }
    const t = line(c, ctx, details.angles.length);
    // An unknown check still counts when it is not ok: never hide a problem.
    if (t) lines.push({ id: c.id, status: c.status, text: t[0], hover: t[1] });
    else if (c.status !== "ok") lines.push({ id: c.id, status: c.status, text: "Another check did not pass", hover: "This version of the window does not know it." });
  }
  const low = details.angles.filter((a) => a.included && a.flags.includes("footprint_varies")).length;
  if (low) lines.push({ id: "footprint", status: "warn", text: `${count(low, "low-angle point")} only roughly corrected`, hover: "The beam is not fully on the sample there, so the footprint correction is approximate; fit above them." });
  if (!ctx.footprint) lines.push({ id: "no_footprint", status: "note", text: "No footprint correction", hover: "If the beam spills over the sample at low angles, R reads low there and a fit goes wrong; tick Footprint." });
  lines.sort((a, b) => RANK[a.status] - RANK[b.status]);
  const problems = lines.filter((l) => l.status === "warn" || l.status === "fail").length;
  const verdict = details.checks.verdict === "fail" || lines.some((l) => l.status === "fail") ? "fail" : problems ? "check" : "ok";
  const headline = verdict === "fail" ? "Do not use" : verdict === "check" ? `Check ${count(problems, "thing")}` : "Looks right";
  return { verdict, headline, lines };
}
