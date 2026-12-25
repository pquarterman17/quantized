// Phase identification ▸ what it writes to the project: a candidate's reference sticks on
// the plot, and "Accept" (phase labels on the peaks + the saved Library result, one undo
// step). Lazy: only the phase identification window reaches it.

import { analysisDataFingerprint } from "../lib/analysisResultFreshness";
import { resolveToHex } from "../lib/color";
import { livePlot } from "../lib/livePlot";
import { planLiveLabels } from "../lib/peakLabelLive";
import { phaseIdAnalysisResult, type PhaseIdRecipe } from "../lib/phaseIdAnalysisResult";
import { phaseLabel, phaseTitle, plural } from "../lib/phaseIdWording";
import type { Dataset, RefLine } from "../lib/types";
import { IDENTIFIED_TAG, type XrdMatchCandidate, type XrdMatchResult } from "../lib/xrdMatch";
import { nextAnalysisResultId, nextPlotObjectId } from "./idSeq";
import { useApp } from "./useApp";

const LABEL_GROUP = "phase-labels";
/** Overlay colours: the series palette after the first entry (the scan's own colour). */
const STICK_VARS = ["--series-2", "--series-3", "--series-4", "--series-5", "--series-6"] as const;
/** Lines weaker than this share of the strongest get a stick but no text. */
const LABEL_FROM = 0.1;

/** The group label of a candidate's sticks; it is also how its overlay is found again. */
export const stickLabel = (c: XrdMatchCandidate, wavelength: number): string =>
  `${phaseTitle(c)} ${IDENTIFIED_TAG} · λ ${wavelength.toFixed(5)} Å`;

/** The group ids of the candidate overlays on the graph, by group label. */
export function overlayGroups(refLines: readonly RefLine[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of refLines) if (r.groupId && r.groupLabel?.includes(IDENTIFIED_TAG)) out.set(r.groupLabel, r.groupId);
  return out;
}

/** Show or hide a candidate's reference lines as sticks: height by relative intensity
 *  (equal heights when it has none), (hkl) on the strong ones. One undo step each way. */
export function togglePhaseSticks(c: XrdMatchCandidate, wavelength: number): void {
  const s = useApp.getState();
  const label = stickLabel(c, wavelength);
  const groups = overlayGroups(s.refLines);
  const shown = groups.get(label);
  if (shown) {
    s.recordHistory(`hide ${c.name} lines`);
    useApp.setState((st) => ({ refLines: st.refLines.filter((r) => r.groupId !== shown) }));
    return;
  }
  const top = Math.max(0, ...c.lines.map((l) => l.ref_intensity ?? 0));
  const token = STICK_VARS[groups.size % STICK_VARS.length]!;
  // A saved stick holds a hex colour; the fallback is the reference importer's default.
  const color = resolveToHex(getComputedStyle(document.documentElement).getPropertyValue(token)) ?? "#d97706";
  const groupId = nextPlotObjectId("phase-candidate");
  s.recordHistory(`show ${c.name} lines`);
  useApp.setState((st) => ({
    refLines: [...st.refLines, ...c.lines.map((l, i): RefLine => {
      const rel = l.ref_intensity === null || top <= 0 ? 1 : l.ref_intensity / top;
      return {
        id: nextPlotObjectId("ref"), axis: "x", value: l.two_theta, label: l.label, groupId,
        ...(i === 0 ? { groupLabel: label } : {}),
        stick: { intensity: rel, baseline: 0.02, height: 0.3, color, visible: true, showLabel: rel >= LABEL_FROM },
      };
    })],
    status: `showing ${plural(c.lines.length, "line")} of ${c.name}`,
  }));
}

/** Why "Accept" cannot run now, or null. */
export function acceptProblem(source: Dataset): string | null {
  const s = useApp.getState();
  const live = s.datasets.find((d) => d.id === source.id);
  if (!live || live.pending) return "the worksheet is not fully loaded";
  if (analysisDataFingerprint(live) !== analysisDataFingerprint(source)) return "the data changed since this identification: run it again";
  if (s.historySuppressed) return "another operation is in progress: try again in a moment";
  return null;
}

/** Label every matched peak with its phase and (hkl) and save the identification to the
 *  Library, as one undo step. Labels of an earlier Accept are replaced. Returns the saved
 *  result's id, or null (with the reason in the status line) when nothing was changed. */
export async function acceptPhases(source: Dataset, recipe: PhaseIdRecipe, r: XrdMatchResult): Promise<string | null> {
  const app = useApp.getState();
  const problem = acceptProblem(source);
  if (problem) {
    app.setStatus(`not saved: ${problem}`, "danger");
    return null;
  }
  const wanted = r.phases.flatMap((p) => p.matches.map((m) => ({
    text: phaseLabel(p, m.label), center: m.two_theta, dip: false, strength: m.obs_intensity ?? 1,
  }))).sort((a, b) => a.center - b.center);
  // The labels go on the graph only while it shows this worksheet; the result is saved either way.
  const plot = app.activeId === source.id ? livePlot() : null;
  const plan = plot ? planLiveLabels(plot, wanted) : null;
  const id = nextAnalysisResultId();
  const result = phaseIdAnalysisResult(id, source, recipe, r);
  const placed = plan ? wanted.flatMap((w, i) => (plan.notes[i] ? [{ text: w.text, note: plan.notes[i]! }] : [])) : [];
  await app.withHistoryBatch("accept phase identification", async (token) => {
    const s = useApp.getState();
    s.recordHistory("accept phase identification", token);
    const overlays = new Set(overlayGroups(s.refLines).values());
    useApp.setState((st) => ({
      annotations: st.annotations.filter((a) => !a.groupId?.startsWith(LABEL_GROUP)),
      analysisResults: [...st.analysisResults, result],
      // The peak labels now carry the (hkl): the same text on the overlay sticks would sit on them.
      refLines: st.refLines.map((l) => (l.stick?.showLabel && l.groupId && overlays.has(l.groupId) ? { ...l, stick: { ...l.stick, showLabel: false } } : l)),
    }));
    const groupId = nextPlotObjectId(LABEL_GROUP);
    for (const { text, note } of placed) {
      const noteId = s.addAnnotation(note.x, note.y, text, token);
      s.updateAnnotation(noteId, { groupId, look: note.look }, token);
    }
  });
  const missing = wanted.length - placed.length;
  useApp.getState().setStatus(
    `saved ${result.name}; labeled ${plural(placed.length, "peak")}${missing ? ` (${missing} had no room or are not on this graph)` : ""}`,
  );
  return id;
}
