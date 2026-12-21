import { describe, expect, it } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import {
  fromFitResult,
  niceUp,
  offsetFactor,
  rChips,
  residualPanel,
  rPanel,
  sldChips,
  sldPanel,
  type WsPlotInput,
  type WsResultLike,
} from "./reflWsPlots";

const input = fromFitResult(mock as unknown as WsResultLike);

describe("offsets by decade", () => {
  it("scales data set k by 10^-k", () => {
    expect([0, 1, 2, 3].map(offsetFactor)).toEqual([1, 0.1, 0.01, 0.001]);
  });

  it("draws each data set and its fit at its own decade", () => {
    const panel = rPanel(input)!;
    const x = panel.payload.data[0] as number[];
    mock.curves.forEach((c, k) => {
      const data = panel.payload.data[1 + 2 * k] as (number | null)[];
      const fit = panel.payload.data[2 + 2 * k] as (number | null)[];
      c.q.forEach((q, i) => {
        const at = x.indexOf(q);
        expect(data[at]).toBeCloseTo(c.r[i] * 10 ** -k, 12);
        expect(fit[at]).toBeCloseTo((c.model[i] as number) * 10 ** -k, 12);
      });
    });
    expect(panel.payload.series.map((s) => s.kind)).toEqual(["points", "line", "points", "line", "points", "line", "points", "line"]);
  });

  it("gives every set a chip with its decade; the first has none", () => {
    const chips = rChips(input);
    expect(chips).toHaveLength(4);
    expect(chips.map((c) => c.exponent)).toEqual([null, 1, 2, 3]);
    expect(chips[1].text).toBe("S1 -- x10^-1");
    expect(chips[0].text).toBe("S1 ++");
    expect(new Set(chips.map((c) => c.index)).size).toBe(4);
  });
});

describe("a DREAM band follows its data set", () => {
  it("is scaled by the same decade as the data", () => {
    const q = mock.curves[1].q;
    const flat = (v: number) => q.map(() => v);
    const withBand: WsPlotInput = {
      ...input,
      rBands: [
        { set: "S1", spin: "+", q: mock.curves[0].q, lo95: flat(0.1), lo68: flat(0.2), median: flat(0.3), hi68: flat(0.4), hi95: flat(0.5) },
        { set: "S2", spin: "-", q: mock.curves[3].q, lo95: flat(0.1), lo68: flat(0.2), median: flat(0.3), hi68: flat(0.4), hi95: flat(0.5) },
      ],
    };
    const panel = rPanel(withBand)!;
    // the band of the first data set (x1) and of the fourth (x10^-3)
    const labels = panel.payload.series.map((s) => s.label);
    const first = labels.indexOf("band lo95");
    expect((panel.payload.data[1 + first] as number[]).find((v) => v != null)).toBeCloseTo(0.1, 12);
    const last = labels.lastIndexOf("band lo95");
    expect((panel.payload.data[1 + last] as number[]).find((v) => v != null)).toBeCloseTo(0.1e-3, 15);
    expect(panel.bands).toHaveLength(4);
    // each band shades between its own hi and lo edge series (1-based uPlot positions are added by the plot)
    const b = panel.bands[0];
    expect(labels[b.hi]).toBe("band hi95");
    expect(labels[b.lo]).toBe("band lo95");
    expect(panel.looks[b.hi]).toEqual({ index: 0, edge: true });
    expect(panel.looks[panel.bands[2].hi].index).toBe(3);
  });
});

describe("residual strip", () => {
  const strip = residualPanel(input).panel!;

  it("has one zero line per data set, a step apart", () => {
    expect(strip.refLines.map((l) => l.value)).toEqual(strip.zeros);
    expect(strip.zeros).toEqual([0, -strip.step, -2 * strip.step, -3 * strip.step]);
    expect(strip.yTicks.text).toEqual(["0", "0", "0", "0"]);
  });

  it("shifts each set's residuals onto its own zero line and keeps them clear of the next", () => {
    mock.curves.forEach((c, k) => {
      const col = strip.payload.data[1 + k] as (number | null)[];
      const x = strip.payload.data[0] as number[];
      c.q.forEach((q, i) => {
        expect(col[x.indexOf(q)]).toBeCloseTo(c.residual[i] + strip.zeros[k], 9);
      });
      const finite = col.filter((v): v is number => v != null);
      expect(Math.max(...finite)).toBeLessThan(strip.zeros[k] + strip.step / 2);
      expect(Math.min(...finite)).toBeGreaterThan(strip.zeros[k] - strip.step / 2);
    });
    expect(strip.yRange[1]).toBeGreaterThan(0);
    expect(strip.yRange[0]).toBeLessThan(strip.zeros[3]);
  });

  it("says why there is no strip when residuals are unknown (dR residuals of an old record)", () => {
    const old: WsPlotInput = { ...input, curves: input.curves.map((c) => ({ ...c, residual: undefined })) };
    const res = residualPanel(old);
    expect(res.panel).toBeNull();
    expect(res.note).toMatch(/re-run/);
  });

  it("recomputes log residuals exactly when none were stored", () => {
    const log: WsPlotInput = { ...input, weighting: "log", curves: [{ ...input.curves[0], residual: undefined }] };
    const p = residualPanel(log).panel!;
    const c = input.curves[0];
    const i = 5;
    const got = (p.payload.data[1] as number[])[(p.payload.data[0] as number[]).indexOf(c.q[i])];
    expect(got).toBeCloseTo(Math.log10(c.model[i] as number) - Math.log10(c.r[i]), 12);
  });

  it("rounds the half-range up to a nice number", () => {
    expect([niceUp(0.9), niceUp(2.1), niceUp(7), niceUp(0)]).toEqual([1, 3, 7.5, 1]);
  });
});

describe("SLD", () => {
  it("draws one profile per (spin, sample) in the colour of its data set", () => {
    const panel = sldPanel(input)!;
    expect(panel.payload.series).toHaveLength(4);
    const chips = sldChips(input);
    expect(chips.map((c) => c.text)).toEqual(["S1 (-)", "S1 (+)", "S2 (-)", "S2 (+)"]);
    // curves are ++ and -- of S1 then S2: S1(+) is data set 0, S1(-) is 1, S2(+) 2, S2(-) 3
    expect(chips.map((c) => c.index)).toEqual([1, 0, 3, 2]);
    expect(panel.looks.map((l) => l.index)).toEqual([1, 0, 3, 2]);
  });

  it("draws a band behind its profile", () => {
    const z = mock.sld_profiles[0].z;
    const flat = (v: number) => z.map(() => v);
    const bands = mock.sld_profiles.map((p) => ({ set: p.set, spin: p.spin as "+" | "-", z, lo95: flat(1), lo68: flat(2), median: flat(3), hi68: flat(4), hi95: flat(5) }));
    const panel = sldPanel({ ...input, sldBands: bands })!;
    expect(panel.bands).toHaveLength(8);
    expect(panel.payload.series).toHaveLength(4 * 5);
  });
});
