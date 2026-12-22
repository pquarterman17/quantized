// The results and posterior tables name layers as the model table and the constraints editor do ("Silicon SLD", not
// "B.L2.sld"), the raw name staying in the tooltip; the DREAM notes are one line each, with their facts.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { dreamResult } from "../reflectivity/reflFit.testkit";
import { DREAM_DEFAULTS, posteriorSummary } from "../reflectivity/reflPosterior";
import PlotBox from "./PlotBox";
import PosteriorTable from "./PosteriorTable";
import ResultsPane from "./ResultsPane";
import { toFriendly, toWire } from "./modelPaneView";
import { friendlyParam, resultBadges, resultGroups, type WsParamResult } from "./reflWsResults";
import { scaleLine, shortCaveat, shortWarning } from "./reflWsUncertaintyText";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { enableMixture } from "./reflWsMixtureOps";
import { starterModel } from "./reflWsModelOps";

const names = { layerNames: ["Air", "Nickel", "Silicon"], secondLayerNames: ["Vacuum", "Cobalt", "Wafer"] };
const ctx = { layerIds: ["a", "b", "c"], ...names, samples: [{ id: "S1", label: "Sample 1" }] };
const p = (name: string, extra: Partial<WsParamResult> = {}): WsParamResult =>
  ({ name, value: 2e-6, stderr: 1e-8, vary: true, tie: null, at_bound: false, not_determined: false, ...extra }) as unknown as WsParamResult;

describe("friendly parameter names", () => {
  it("names the second stack by its own layers, under its own group", () => {
    expect(friendlyParam("B.L2.sld", names)).toEqual({ label: "Wafer SLD", group: "B", prefix: "Stack 2 " });
    expect(friendlyParam("L2.sld", names)).toEqual({ label: "Silicon SLD", group: "S1", prefix: "" });
    const groups = resultGroups([p("L1.thickness"), p("B.L1.thickness"), p("B.L2.roughness", { tie: "L2.roughness", vary: false })], ctx);
    expect(groups.map((g) => [g.id, g.label])).toEqual([["S1", "Sample 1"], ["B", "Second stack"]]);
    expect(groups[1].rows.map((r) => r.label)).toEqual(["Cobalt thickness", "Wafer roughness"]);
    expect(groups[1].rows[1].tie).toBe("Silicon.roughness");
    expect(groups[1].rows[0].name).toBe("B.L1.thickness"); // the wire name is kept (the tooltip)
  });

  it("leaves the second stack's rows out of the first stack's model badges", () => {
    expect(resultBadges([p("B.L1.thickness", { at_bound: true })], ctx)).toEqual({});
  });

  it("shows the second stack's own layer names in the constraints editor and reads them back", () => {
    let m = enableMixture(starterModel(TEST_PRESETS, "neutron"), null, "bare");
    m = { ...m, mixture: { ...m.mixture!, layers: m.mixture!.layers.map((l, i) => (i === 1 ? { ...l, name: "Wafer" } : l)) } };
    const first = m.layers[m.layers.length - 1].name.replace(/[^A-Za-z0-9_]+/g, "_");
    expect(toFriendly("B.L1.sld", m)).toBe("B.Wafer.sld");
    expect(toFriendly("L2.sld", m)).toBe(`${first}.sld`);
    expect(toWire("B.Wafer.sld", m)).toBe("B.L1.sld");
  });

  it("shows the posterior rows with layer names and the raw name as the tooltip", () => {
    const post = posteriorSummary(dreamResult(), DREAM_DEFAULTS, "2026-10-15T00:00:00Z");
    const first = post.parameters[0];
    const renamed = { ...post, parameters: [{ ...first, name: "B.L1.thickness", tie: null }] };
    render(<PosteriorTable posterior={renamed} ls={[]} names={names} />);
    const head = screen.getByRole("rowheader", { name: /Stack 2 Cobalt thickness/ });
    expect(head).toHaveAttribute("title", "B.L1.thickness");
  });
});

describe("one-line DREAM notes", () => {
  const conv = { converged: false, rhat_threshold: 1.2, rhat_max: 1.5, burn: 1, thin: 1, n_draws: 1, n_chains: 1, flagged: ["L1.thickness"], unmeasured: [], stopped: "completed", reproducible: true };
  it("keeps what changes the reading, short, in layer names", () => {
    const c = shortCaveat({ convergence: conv } as never, names);
    expect(c).toBe("R-hat above 1.2 for Nickel thickness: chains not mixed.");
    expect(shortWarning("the bounds, not the data, limit the 95% interval (it ends at a bound, or spans most of the range; widen the bound, or fix or tie the parameter) for: L1.thickness, B.L2.sld", names)).toBe(
      "Interval limited by a bound: Nickel thickness, Stack 2 Wafer SLD.",
    );
    expect(shortWarning("sampling stopped at the 5 s time limit after 3 of 9 generations; the intervals are provisional", names)).toBeNull();
    expect(scaleLine(1.44)).toMatch(/×1\.20 here/);
    expect(scaleLine(null).length).toBeLessThan(90);
  });
});

describe("the status chip host", () => {
  const props = { running: false, stale: false, error: null, context: ctx, result: null } as const;
  it("draws the chip in the given host and nowhere else", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(<ResultsPane {...props} chipHost={host} />);
    expect(host.querySelector('[data-testid="ws-status-chip"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="ws-status-chip"]')).toHaveLength(1);
  });
  it("waits (draws nothing) while the host is not there yet, and draws in place when none is asked for", () => {
    const { unmount } = render(<ResultsPane {...props} chipHost={null} />);
    expect(screen.queryByTestId("ws-status-chip")).toBeNull();
    unmount();
    render(<ResultsPane {...props} />);
    expect(screen.getByTestId("ws-status-chip")).toBeTruthy();
  });
});

describe("PlotBox", () => {
  it("never sets its own height: the plot is drawn to the box it was given", () => {
    let seen = 0;
    render(
      <PlotBox testId="b" kind="r" share={2} fallback={321}>
        {(h) => {
          seen = h;
          return null;
        }}
      </PlotBox>,
    );
    expect(seen).toBe(321);
    const box = screen.getByTestId("b");
    expect(box.style.height).toBe("");
    expect(box.style.flexGrow).toBe("2");
  });
});
