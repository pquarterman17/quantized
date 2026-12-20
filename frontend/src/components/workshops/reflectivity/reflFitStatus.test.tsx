// Fit quality is not "the optimiser stopped": a high reduced chi-squared is not
// green and says so; no verdict (old saved fit) is never green; multi-start
// advice and the solutions list render; the verdict survives a stored round trip.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ReflFitVerdict, ReflMultistart } from "../../../lib/api/reflectivity";
import FitResults from "./FitResults";
import { fitResponse, makeRecord } from "./reflFit.testkit";
import { decodeRecord, encodeRecord } from "./reflFitRecord";
import { fitStatus, TONE_COLOUR } from "./reflFitStatus";

const POOR: ReflFitVerdict = {
  status: "poor", reduced_chi2: 60, dof: 248, p_value: 0, limit: 1.22, p_poor: 0.01, advise_multistart: true,
  message: "The model does not describe the data: reduced chi-squared is 60.00, about 1 is expected.",
  advice: "Try several starting points: this fit is a single local search and its chi-squared is high.",
};
const GOOD: ReflFitVerdict = {
  status: "good", reduced_chi2: 1.02, dof: 248, p_value: 0.4, limit: 1.22, p_poor: 0.01, advise_multistart: false,
  message: "Consistent with the data within its uncertainties: reduced chi-squared 1.02.", advice: null,
};

describe("fitStatus", () => {
  it("keeps 'optimiser stopped' apart from 'model fits': a poor fit with success=true is danger, never ok", () => {
    const s = fitStatus({ success: true, message: "converged", verdict: POOR });
    expect(s.optimiser.tone).toBe("muted"); // stopping normally is not an achievement
    expect(s.quality.tone).toBe("danger");
    expect(s.quality.text).toMatch(/does not describe the data/);
    expect(s.advice).toMatch(/several starting points/);
  });
  it("is ok only for a good verdict; unchecked is muted", () => {
    expect(fitStatus({ success: true, message: "m", verdict: GOOD }).quality.tone).toBe("ok");
    const un = fitStatus({ success: true, message: "m", verdict: { ...GOOD, status: "unchecked", reduced_chi2: null } });
    expect(un.quality.tone).toBe("muted");
  });
  it("a result with no verdict is never green and says it was not assessed", () => {
    const s = fitStatus({ success: true, message: "m" });
    expect(s.quality.tone).toBe("muted");
    expect(s.quality.text).toMatch(/not assessed/);
  });
  it("a non-converged optimiser is a warning", () => {
    expect(fitStatus({ success: false, message: "max_nfev", verdict: GOOD }).optimiser.tone).toBe("warn");
  });
});

const MS: ReflMultistart = {
  starts: 8, completed: 8, seed: 0, best_hits: 3, equivalent_delta: 11.8, ambiguous: true,
  solutions: [
    { objective: 250, reduced: 1.01, delta_chi2: 0, hits: 3, equivalent: true, parameters: { "L1.thickness": 300 } },
    { objective: 256, reduced: 1.03, delta_chi2: 6, hits: 2, equivalent: true, parameters: { "L1.thickness": 150 } },
    { objective: 600, reduced: 2.4, delta_chi2: 350, hits: 3, equivalent: false, parameters: { "L1.thickness": 90 } },
  ],
};

describe("FitResults", () => {
  it("a poor fit renders in the danger colour with the plain-words text and the advice", () => {
    const { curves: _c, sld_profiles: _s, ...res } = fitResponse({ success: true, verdict: POOR });
    render(<FitResults result={res} />);
    const q = screen.getByTestId("refl-fit-quality");
    expect(q).toHaveAttribute("data-status", "poor");
    expect(q.style.color).toBe(TONE_COLOUR.danger);
    expect(q.textContent).toMatch(/does not describe the data/);
    expect(screen.getByTestId("refl-fit-advice").textContent).toMatch(/Try several starting points/);
    expect(screen.getByTestId("refl-fit-status").style.color).not.toBe(TONE_COLOUR.ok);
  });
  it("a good fit is the only green one", () => {
    const { curves: _c, sld_profiles: _s, ...res } = fitResponse({ verdict: GOOD });
    render(<FitResults result={res} />);
    expect(screen.getByTestId("refl-fit-quality").style.color).toBe(TONE_COLOUR.ok);
    expect(screen.queryByTestId("refl-fit-advice")).toBeNull();
  });
  it("lists the solutions the data cannot tell apart, never picking silently", () => {
    const { curves: _c, sld_profiles: _s, ...res } = fitResponse({ verdict: { ...GOOD, advice: null }, multistart: MS });
    render(<FitResults result={res} />);
    const box = screen.getByTestId("refl-fit-multistart");
    expect(box.textContent).toMatch(/3 of 8 starting points reached the best fit/);
    expect(box.textContent).toMatch(/2 different solutions about equally well/);
    expect(box.textContent).toMatch(/fits about as well/);
    expect(box.textContent).toMatch(/clearly worse/);
  });
});

describe("stored round trip", () => {
  it("keeps the verdict and multistart; a malformed verdict costs only the verdict", () => {
    const rec = makeRecord();
    rec.result = { ...rec.result, verdict: GOOD, multistart: MS };
    const back = decodeRecord(JSON.parse(JSON.stringify(encodeRecord(rec))));
    expect(back?.result.verdict).toEqual(GOOD);
    expect(back?.result.multistart).toEqual(MS);
    const bad = JSON.parse(JSON.stringify(encodeRecord(rec)));
    bad.result.verdict = { status: "great" };
    const kept = decodeRecord(bad);
    expect(kept).not.toBeNull();
    expect(kept?.result.verdict).toBeUndefined();
    expect(kept?.result.multistart).toEqual(MS);
  });
});
