// Phase identification (search/match): the wire types of POST /api/reductions/xrd-match
// (routes/xrd_match.py) and the pure bridges between the plot's reference sticks and it.
// No React, no store, no fetch. The method, the figure of merit and the confidence
// levels are documented in calc/phase_match.py.

import type { components } from "./api/schema";
import type { RefLine } from "./types";

type Schemas = components["schemas"];

export type XrdMatchRequest = Schemas["XrdMatchRequest"];
export type XrdMatchResult = Schemas["XrdMatchResult"];
export type XrdMatchCandidate = Schemas["XrdMatchCandidate"];
export type XrdIdentifiedPhase = Schemas["XrdIdentifiedPhase"];
export type XrdMatchStructure = Schemas["StructureIn"];

export interface XrdMatchPattern {
  name: string;
  wavelength?: number;
  lines: { two_theta: number; intensity?: number; label?: string }[];
}

/** Group-label suffixes of the sticks this app computed itself. They are overlays of a
 *  candidate, so the search leaves them out: it scores those phases directly. */
export const BUILT_IN_TAG = "(built-in)";
export const IDENTIFIED_TAG = "(candidate)";

const LAMBDA_NOTE = /λ\s*([0-9]*\.?[0-9]+)/;

/** The stick patterns on the plot (one per groupId) as match patterns. Overlays this app
 *  computed (built-in phases, candidates) are left out unless `overlays` asks for them:
 *  peak labels take their (hkl) from every stick the user can see.
 *  A group whose label records λ carries it; "λ unknown" sends none, and the
 *  backend then assumes the scan's λ and flags it. */
export function patternsFromRefLines(refLines: readonly RefLine[], overlays = false): XrdMatchPattern[] {
  const groups = new Map<string, { name: string; wavelength?: number; lines: XrdMatchPattern["lines"] }>();
  for (const r of refLines) {
    if (r.axis !== "x" || !r.stick || !r.groupId || !Number.isFinite(r.value) || !(r.value > 0 && r.value < 180)) continue;
    let g = groups.get(r.groupId);
    if (!g) {
      const note = r.groupLabel ?? "";
      const lam = LAMBDA_NOTE.exec(note);
      g = { name: note.split(" · λ")[0].trim() || r.groupId, wavelength: lam ? Number(lam[1]) : undefined, lines: [] };
      groups.set(r.groupId, g);
    }
    const intensity = r.stick.intensity;
    g.lines.push({ two_theta: r.value, label: r.label ?? "", ...(Number.isFinite(intensity) && intensity >= 0 ? { intensity } : {}) });
  }
  return [...groups.values()]
    .filter((g) => (overlays || ![BUILT_IN_TAG, IDENTIFIED_TAG].some((tag) => g.name.includes(tag))) && g.lines.length > 0)
    .map((g) => ({ name: g.name.replace(BUILT_IN_TAG, "").replace(IDENTIFIED_TAG, "").trim(), ...(g.wavelength && g.wavelength >= 0.2 && g.wavelength <= 10 ? { wavelength: g.wavelength } : {}), lines: g.lines }));
}

/** Per input peak: the accepted phase's matched line (hkl label) and phase name. */
export function peakAssignments(result: XrdMatchResult, nPeaks: number): ({ hkl: string; phase: string } | null)[] {
  const out: ({ hkl: string; phase: string } | null)[] = Array.from({ length: nPeaks }, () => null);
  for (const ph of result.phases) for (const m of ph.matches) out[m.peak_index] = { hkl: m.label, phase: ph.name };
  return out;
}
