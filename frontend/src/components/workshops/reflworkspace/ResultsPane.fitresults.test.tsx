// What the results pane says about a fit (ported from the old window's FitResults tests): the optimiser
// stopping is not the model fitting; only a good verdict is green; the solutions the data cannot tell apart
// are listed, never picked silently; a parameter the data do not determine is named with its reason and has
// no error; a log-weighted objective is never called a chi-squared.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ReflFitVerdict, ReflMultistart } from "../../../lib/api/reflectivity";
import { fitResponse } from "../reflectivity/reflFit.testkit";
import { TONE_COLOUR } from "../reflectivity/reflFitStatus";
import MultistartList from "./MultistartList";
import ResultsPane from "./ResultsPane";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));

const POOR: ReflFitVerdict = {
  status: "poor", reduced_chi2: 60, dof: 248, p_value: 0, limit: 1.22, p_poor: 0.01, advise_multistart: true,
  message: "The model does not describe the data: reduced chi-squared is 60.00, about 1 is expected.",
  advice: "Try several starting points: this fit is a single local search and its chi-squared is high.",
};
const GOOD: ReflFitVerdict = {
  status: "good", reduced_chi2: 1.02, dof: 248, p_value: 0.4, limit: 1.22, p_poor: 0.01, advise_multistart: false,
  message: "Consistent with the data within its uncertainties: reduced chi-squared 1.02.", advice: null,
};
const MS: ReflMultistart = {
  starts: 8, completed: 8, seed: 0, best_hits: 3, equivalent_delta: 11.8, ambiguous: true,
  solutions: [
    { objective: 250, reduced: 1.01, delta_chi2: 0, hits: 3, equivalent: true, parameters: { "L1.thickness": 300 } },
    { objective: 256, reduced: 1.03, delta_chi2: 6, hits: 2, equivalent: true, parameters: { "L1.thickness": 150 } },
    { objective: 600, reduced: 2.4, delta_chi2: 350, hits: 3, equivalent: false, parameters: { "L1.thickness": 90 } },
  ],
};

const ctx = { layerIds: ["a", "b", "c"], layerNames: ["Air", "Ni", "Si"] };
const summary = (over: Parameters<typeof fitResponse>[0]) => {
  const { curves: _c, sld_profiles: _s, ...res } = fitResponse(over);
  return res;
};
const show = (res: ReturnType<typeof summary>) => render(<ResultsPane result={res} running={false} stale={false} error={null} context={ctx} />);
/** The parameters, the messages and the multistart list sit behind Details. */
const showDetails = (res: ReturnType<typeof summary>) => {
  show(res);
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
};

describe("the status chip and its messages", () => {
  it("a poor fit is danger-coloured in plain words with the advice, though the optimiser stopped normally", () => {
    show(summary({ success: true, verdict: POOR }));
    const chip = screen.getByTestId("ws-status-chip");
    expect(chip).toHaveAttribute("data-state", "poor");
    expect((chip.querySelector(".qzk-wsr-dot") as HTMLElement).style.background).toBe(TONE_COLOUR.danger);
    fireEvent.click(chip);
    const list = screen.getByTestId("ws-messages");
    expect(list.textContent).toMatch(/does not describe the data/);
    expect(list.textContent).toMatch(/Turn on several starting points/);
    // "the optimiser stopped normally" is a fact, not an achievement: it is never in the green
    const items = within(list).getAllByRole("listitem");
    expect(items.some((li) => li.style.color === TONE_COLOUR.ok)).toBe(false);
  });

  it("a good fit is the only green one, and has no advice", () => {
    show(summary({ verdict: GOOD }));
    const chip = screen.getByTestId("ws-status-chip");
    expect(chip).toHaveAttribute("data-state", "good");
    expect((chip.querySelector(".qzk-wsr-dot") as HTMLElement).style.background).toBe(TONE_COLOUR.ok);
    fireEvent.click(chip);
    expect(screen.getByTestId("ws-messages").textContent).not.toMatch(/starting points/);
  });
});

describe("the multistart list", () => {
  it("lists the solutions the data cannot tell apart, never picking silently", () => {
    render(<MultistartList multistart={MS} weighted />);
    const box = screen.getByTestId("refl-fit-multistart");
    expect(box.textContent).toMatch(/3 of 8 starting points reached the best fit/);
    expect(box.textContent).toMatch(/2 different solutions about equally well/);
    expect(box.textContent).toMatch(/fits about as well/);
    expect(box.textContent).toMatch(/clearly worse/);
  });

  it("is part of the results of a multistart fit", () => {
    showDetails(summary({ verdict: { ...GOOD, advice: null }, multistart: MS }));
    expect(screen.getByTestId("refl-fit-multistart")).toBeTruthy();
  });
});

describe("the parameters", () => {
  it("names a parameter the data do not determine, with its reason, and shows no error for it", () => {
    const res = summary({});
    const params = res.parameters.map((p) => (p.name === "L1.roughness" ? { ...p, at_bound: false, not_determined: true } : p));
    showDetails({ ...res, parameters: params });
    const row = screen.getAllByTestId("ws-param-row").find((r) => /roughness/.test(r.textContent ?? ""))!;
    expect(row).toHaveTextContent("not determined");
    expect(row).not.toHaveTextContent("at a bound");
    expect(within(row).getByTestId("ws-param-err").textContent).toBe("–");
    expect(screen.getByText("not determined")).toHaveAttribute("title", expect.stringMatching(/held at its fitted value/));
  });

  it("shows value and error, a dash for a missing error, and the bound flag", () => {
    showDetails(summary({}));
    expect(screen.getByTestId("ws-objective")).toHaveTextContent("1.25");
    const rows = screen.getAllByTestId("ws-param-row");
    const rough = rows.find((r) => /roughness/.test(r.textContent ?? ""))!;
    expect(within(rough).getByTestId("ws-param-err").textContent).toBe("–");
    expect(rough).toHaveTextContent("at a bound");
    const thick = rows.find((r) => /thickness/.test(r.textContent ?? ""))!;
    expect(within(thick).getByTestId("ws-param-err").textContent).toMatch(/0\.8/);
    expect(screen.getByText("42")).toBeInTheDocument(); // evaluations
  });

  it("never labels the log-weighted objective a chi-squared", () => {
    show(summary({ weighting: "log", chi2: null, reduced_chi2: null, sum_sq_log: 0.4, reduced_sum_sq_log: 0.004, verdict: undefined }));
    const pane = screen.getByLabelText("fit results");
    expect(pane.textContent).not.toMatch(/χ|chi/i);
    expect(screen.getByTestId("ws-objective")).toHaveTextContent("0.004");
  });
});
