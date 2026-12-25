// The DREAM run whose best draw is still far from the data (`misfit`): kept on the record, said beside the convergence
// statement, and absent from good runs and from runs saved before the field existed.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { bandDatasets } from "../reflectivity/reflDreamBands";
import { dreamResult, makeDataset, makeRecord } from "../reflectivity/reflFit.testkit";
import { DREAM_DEFAULTS, decodePosterior, posteriorCaveat, posteriorSummary } from "../reflectivity/reflPosterior";
import { misfitLine } from "./reflWsUncertaintyText";
import WsNotices, { dreamVerdict } from "./WsNotices";
import type { ReflWsRun } from "./useReflWsRun";

const RAN = "2026-12-25T12:00:00.000Z";
const misfit = { chi2: 5877286, n_points: 280, reduced_chi2: 20990.3, limit: 4, message: "The best chi-squared this run found is 5.877e+06 on 280 points." };
const converged = () => {
  const r = dreamResult();
  return dreamResult({ misfit, convergence: { ...r.convergence, converged: true, flagged: [], unmeasured: [], rhat_max: 1.01 } });
};

afterEach(cleanup);

describe("a run that does not fit the data", () => {
  it("keeps the note through the stored form, although the chains converged", () => {
    const s = posteriorSummary(converged(), DREAM_DEFAULTS, RAN);
    expect(s.convergence.converged).toBe(true);
    expect(decodePosterior(JSON.parse(JSON.stringify(s)))?.misfit).toEqual(misfit);
    expect(posteriorCaveat(s)).toBe(misfit.message);
  });

  it("says the numbers beside the convergence verdict", () => {
    const record = { ...makeRecord(), posterior: posteriorSummary(converged(), DREAM_DEFAULTS, RAN) };
    const line = "The best fit is far from the data within its error bars: χ² 5877000 on 280 points (reduced 21000, limit 4). These intervals are not the uncertainty of a fitting model.";
    expect(misfitLine(record.posterior)).toBe(line);
    expect(dreamVerdict(record)).toBe(line);
    const run = { error: null, dream: { busy: false, error: null, progress: null } } as unknown as ReflWsRun;
    render(<WsNotices problems={[]} run={run} shown={record} />);
    expect(screen.getByTestId("ws-dream-verdict").textContent).toBe(line);
  });

  it("still says that such a run stopped early", () => {
    const r = dreamResult();
    const s = posteriorSummary(dreamResult({ misfit, convergence: { ...r.convergence, converged: false, stopped: "deadline" } }), DREAM_DEFAULTS, RAN);
    expect(posteriorCaveat(s)).toMatch(/^The best chi-squared .* Sampling stopped early \(time limit\)/);
    expect(dreamVerdict({ ...makeRecord(), posterior: s })).toMatch(/^The best fit is far .* stopped at its time limit/);
  });

  it("names the channel when only one is far off", () => {
    const s = posteriorSummary(dreamResult({ misfit: { ...misfit, channel: "+-" } }), DREAM_DEFAULTS, RAN);
    expect(misfitLine(decodePosterior(s)!)).toMatch(/^Channel \+- is far from the data/);
  });

  it("says so when the best draw fits but many draws do not", () => {
    const s = posteriorSummary(dreamResult({ misfit: { ...misfit, stray: 0.6 } }), DREAM_DEFAULTS, RAN);
    expect(misfitLine(decodePosterior(s)!)).toBe("60 % of the draws fit far worse than the best one: the medians and intervals can be wrong.");
  });

  it("marks the band datasets made from it", () => {
    const out = bandDatasets(converged(), makeRecord({}, ["a"]), [makeDataset("a")], RAN);
    expect(JSON.stringify(out.map((d) => d.data.metadata))).toContain(misfit.message);
  });

  it("is silent for a good run and for one saved before the field existed", () => {
    const s = posteriorSummary(dreamResult({ misfit: null }), DREAM_DEFAULTS, RAN);
    expect(s).not.toHaveProperty("misfit");
    expect(decodePosterior(s)).not.toHaveProperty("misfit");
    expect(misfitLine(s)).toBeNull();
    expect(decodePosterior({ ...s, misfit: "garbage" })).not.toHaveProperty("misfit");
  });
});
