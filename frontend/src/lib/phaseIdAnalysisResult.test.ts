import { describe, expect, it } from "vitest";

import { answerOf, phase, scan, META } from "../components/workshops/phaseid/phaseIdTestkit";
import { sanitizeAnalysisResults } from "./analysisResult";
import { isSnapshotResult, snapshotResultState } from "./analysisResultFreshness";
import { phaseIdAnalysisResult } from "./phaseIdAnalysisResult";
import { noPhaseText, orList, phaseLabel, runSummary } from "./phaseIdWording";
import { EXTRA_DESCRIBERS } from "./resultBookDescribe";
import type { Dataset } from "./types";

const source: Dataset = { id: "d1", name: "film.xy", data: scan(META) };
const recipe = {
  peakSource: "3 peaks typed in", wavelengthA: 1.5406, toleranceDeg: 0.2, sample: "powder", shift: "none", substrate: "none", elements: "any", candidates: "built-in phases",
};
const saved = (over = {}) => phaseIdAnalysisResult("r1", source, recipe, answerOf(over), "2026-12-24T00:00:00.000Z");

describe("saved phase identification", () => {
  it("keeps the phases, every matched line, what was missing and what was not assigned", () => {
    const r = saved({ excluded: [{ index: 4, two_theta: 69.1, reason: "substrate Si (400)" }] });
    expect(r.tables?.map((t) => [t.title, t.rows.length])).toEqual([
      ["Phases", 1], ["Matched lines", 2], ["Strong lines not observed", 1], ["Peaks not assigned to a phase", 2],
    ]);
    expect(r.scalarValues?.Interpretation).toBe("Consistent with MgO among the 52 phases searched; 1 of 3 peaks unexplained.");
    expect(r.tables?.[3]?.rows[1]).toEqual([69.1, null, "set aside: substrate Si (400)"]);
  });

  it("carries the doubts as warnings", () => {
    const r = saved({ phases: [phase("A", { confidence: "ambiguous", alternatives: ["B", "C"], reasons: ["Fewer than three lines match."] })] });
    expect(r.warnings).toContain("A could also be B or C.");
    expect(r.warnings).toContain("A: Fewer than three lines match.");
    expect(saved({ notes: ["A limit was reached."] }).warnings).toContain("A limit was reached.");
    expect(runSummary(answerOf({ notes: ["A limit was reached."] }))).toContain("A limit was reached.");
  });

  it("tells two orientations of one phase apart", () => {
    const two = [phase("Gold", { orientation: "(111)", reasons: ["One spacing."] }), phase("Gold", { step: 2, orientation: "(100)" })];
    const r = saved({ phases: two, texture: "single_family" });
    expect(r.scalarValues?.Phases).toBe("Gold, (111) planes only + Gold, (100) planes only");
    expect(new Set(r.tables?.[1]?.rows.map((row) => row[0]))).toEqual(new Set(["Gold (111)", "Gold (100)"]));
    expect(r.warnings).toContain("Gold (111): One spacing.");
  });

  it("is a snapshot result: it survives a project round trip and goes out of date with its data", () => {
    const back = sanitizeAnalysisResults(JSON.parse(JSON.stringify([saved()])));
    expect(back).toHaveLength(1);
    expect(isSnapshotResult(back[0]!)).toBe(true);
    expect(snapshotResultState(back[0]!, [source])).toBe("current");
    expect(snapshotResultState(back[0]!, [{ ...source, data: { ...source.data, values: [[9], [9], [9], [9]] } }])).toBe("out-of-date");
  });

  it("describes its method and settings in the result book", () => {
    expect(EXTRA_DESCRIBERS["phase-identification"]!(saved())).toMatchObject({ inputNote: "3 peaks typed in", settings: expect.arrayContaining([{ label: "Sample", value: "powder" }]) });
  });
});

describe("wording", () => {
  it("marks a label while other phases fit as well", () => {
    expect(phaseLabel(phase("Gold"), "(111)")).toBe("Gold (111)");
    expect(phaseLabel(phase("Gold", { confidence: "ambiguous" }), "(111)")).toBe("Gold? (111)");
    expect(phaseLabel(phase("Gold"), "")).toBe("Gold");
  });

  it("says why there is no answer", () => {
    expect(noPhaseText(answerOf({ phases: [], n_peaks: 0 }), null)).toMatch(/set aside/);
    expect(noPhaseText(answerOf({ phases: [], n_peaks: 1, n_candidates: 0 }), null)).toMatch(/No candidate has a line/);
    expect(noPhaseText(answerOf({ phases: [] }), null)).toMatch(/Textured film/);
    expect(noPhaseText(answerOf({ phases: [], texture: "single_family" }), null)).not.toMatch(/Textured film/);
    expect(orList(["A", "B", "C"])).toBe("A, B or C");
  });

  it("names what the search left out", () => {
    const text = runSummary(answerOf({ n_filtered: 40, n_peaks_outside: 1, skipped: [{ name: "X", reason: "no lines" }] }));
    expect(text).toMatch(/40 left out by element/);
    expect(text).toMatch(/1 peak outside the scan · not searched: X \(no lines\)/);
  });
});
