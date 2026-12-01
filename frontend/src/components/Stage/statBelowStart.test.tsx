// Pass 28 (fix28): the Stat option fields' small honesty fixes, through the real Statistics stage.
//   U1  a marginal bin start inside the data says how many points it leaves out, beside the field and on the status line
//   C1  a refusal beside one option field does not stay once focus moves into another
//   C2  a typed Q-Q percent is sent as the closest double to what the user typed (99.99 -> 0.9999)

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { belowStartText, marginalBelowNote } from "../../lib/statMarginalBelow";
import { levelFraction, levelPercent } from "../../lib/statOptionRules";
import type { MarginalWire } from "../../lib/statMarginal";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const XS = Array.from({ length: 12 }, (_, i) => i);
const YS = XS.map((i) => 1 + i); // 1..12: a start of 5 leaves 4 values (1, 2, 3, 4) out
const DS: Dataset = { id: "m", name: "m.csv", data: { time: XS, values: XS.map((i) => [XS[i], YS[i]]), labels: ["u", "v"], units: ["", ""], metadata: {} } };
const posted: Record<string, unknown>[] = [];

function load(statPicks: Record<string, unknown>) {
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: DS.id, selection: null, yKeys: [0, 1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: statPicks as never, history: [], future: [] });
}

beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    posted.push(b);
    if (path.includes("marginal")) {
      const start = (b.bin_y as { start?: number } | undefined)?.start;
      const below = start === undefined ? 0 : YS.filter((v) => v < start).length; // what the route counts
      return new Response(JSON.stringify({
        kind: "histogram", n: 12, x: XS, y: YS, domain: { x: [0, 11], y: [1, 12] },
        marginals: { x: { edges: [0, 11], counts: [12] }, y: { edges: [start ?? 1, 12], counts: [12 - below], ...(below ? { below_start: below } : {}) } },
      } satisfies MarginalWire), { status: 200, headers: { "content-type": "application/json" } });
    }
    const theo = [-1.2, -0.5, 0, 0.5, 1.2];
    return new Response(JSON.stringify({
      theoretical_quantiles: theo, sample_quantiles: [1, 2, 3, 4, 5], slope: 1, intercept: 3, r_squared: 1, dist: "norm", n: 5,
      ...(b.band ? { band: { method: b.band, level: b.level, lower: theo.map((t) => t + 2), upper: theo.map((t) => t + 4) } } : {}),
    }), { status: 200, headers: { "content-type": "application/json" } });
  }));
});

async function enter(box: HTMLElement, text: string) {
  await userEvent.clear(box);
  await userEvent.type(box, `${text}{Enter}`);
}

describe("a marginal bin start inside the data (U1)", () => {
  it("states the count beside the field and on the status line, the same sentence", async () => {
    load({ mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges", dist2Extra: { binY: { width: 1 } } });
    render(<StatStage />);
    const start = await screen.findByLabelText("y bin start");
    expect(screen.queryByTestId("y-below-start")).toBeNull(); // no start: nothing is left out
    await enter(start, "5");
    const sentence = belowStartText("y", 4);
    expect(sentence).toBe("4 points below the y bin start are not shown");
    await waitFor(() => expect(screen.getByTestId("y-below-start")).toHaveTextContent(sentence));
    expect(screen.getAllByText(sentence).length).toBeGreaterThanOrEqual(2); // the field's note and the status line's
    expect(screen.queryByTestId("x-below-start")).toBeNull();
    await enter(start, "1"); // a start at the minimum leaves nothing out: the note goes
    await waitFor(() => expect(screen.queryByTestId("y-below-start")).toBeNull());
    expect(screen.queryByText(sentence)).toBeNull();
  });

  it("one point reads in the singular, and the note is null for a wire with nothing left out", () => {
    expect(belowStartText("x", 1)).toBe("1 point below the x bin start is not shown");
    const wire = { marginals: { x: { edges: [0, 1], counts: [1] }, y: { edges: [0, 1], counts: [1] } } } as unknown as MarginalWire;
    expect(marginalBelowNote(wire)).toBeNull();
  });
});

describe("a refusal beside an option field (C1)", () => {
  it("does not stay once focus moves into another option field", async () => {
    load({ mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges", dist2Extra: { binX: { width: 1 }, binY: { width: 1 } } });
    render(<StatStage />);
    const xStart = await screen.findByLabelText("x bin start");
    await enter(xStart, "1e400");
    expect(screen.getByRole("alert")).toHaveTextContent("1e400");
    expect(xStart).toHaveAttribute("aria-invalid", "true");
    await userEvent.click(screen.getByLabelText("y bin start"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(xStart).not.toHaveAttribute("aria-invalid");
  });

  it("keeps the focused field's own message while it is the one being edited", async () => {
    load({ mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges", dist2Extra: { binX: { width: 1 }, binY: { width: 1 } } });
    render(<StatStage />);
    const w = await screen.findByLabelText("x bin width");
    await enter(w, "-2");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await userEvent.click(w);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});

describe("a typed Q-Q percent (C2)", () => {
  it("is the closest double to what was typed", () => {
    expect(99.99 / 100).not.toBe(0.9999); // the noise this removes
    for (const p of [99.99, 99.99999, 0.00001, 12.5, 0.0001]) expect(levelPercent(levelFraction(p)), String(p)).toBe(p); // #1363's round trip holds
    expect([99.99, 95, 12.5, 99.9999, 0.0001, 0.00001].map(levelFraction)).toEqual([0.9999, 0.95, 0.125, 0.999999, 0.000001, 0.0000001]);
  });

  it("the level field sends 0.9999 for 99.99 and shows 99.99 back", async () => {
    load({ mode: "qq", dist2Extra: { qq: { band: { method: "order", level: 0.9 } } } });
    render(<StatStage />);
    const box = await screen.findByRole("textbox", { name: "band level percent" });
    await enter(box, "99.99");
    await waitFor(() => expect(posted.at(-1)?.level).toBe(0.9999));
    expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBe(0.9999);
    expect(box).toHaveValue("99.99");
  });
});
