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

  it("draws each data set and its fit at its own decade; the cross sections of one data set share it", () => {
    const panel = rPanel(input)!;
    const x = panel.payload.data[0] as number[];
    // the fixture is two data sets (S1, S2) of two cross sections each: curves 0 and 1 are data set 0, curves 2 and 3 are data set 1
    mock.curves.forEach((c, k) => {
      const decade = k < 2 ? 0 : 1;
      const data = panel.payload.data[1 + 2 * k] as (number | null)[];
      const fit = panel.payload.data[2 + 2 * k] as (number | null)[];
      c.q.forEach((q, i) => {
        const at = x.indexOf(q);
        expect(data[at]).toBeCloseTo(c.r[i] * 10 ** -decade, 12);
        expect(fit[at]).toBeCloseTo((c.model[i] as number) * 10 ** -decade, 12);
      });
    });
    expect(panel.payload.series.map((s) => s.kind)).toEqual(["points", "line", "points", "line", "points", "line", "points", "line"]);
  });

  it("gives every DATA SET a chip with its decade (the first has none) and the marks of its cross sections", () => {
    const chips = rChips(input);
    expect(chips).toHaveLength(2);
    expect(chips.map((c) => c.exponent)).toEqual([null, 1]);
    expect(chips[0].text).toBe("S1 (++, --)");
    expect(chips[1].text).toBe("S2 ×10⁻¹ (++, --)");
    expect(chips[0].marks?.map((m) => m.glyph)).toEqual(["●", "○"]);
    expect(new Set(chips.map((c) => c.index)).size).toBe(2);
  });

  it("gives a data set's cross sections one colour and different marks, and labels the data set at its curves", () => {
    const panel = rPanel(input)!;
    const [pp, fp, mm, fm] = panel.looks;
    expect([pp.index, fp.index, mm.index, fm.index]).toEqual([0, 0, 0, 0]);
    expect(pp).toMatchObject({ shape: "circle", hollow: false });
    expect(mm).toMatchObject({ shape: "circle", hollow: true });
    expect((fm.width as number) < (fp.width as number)).toBe(true);
    expect(panel.labels?.map((l) => [l.text, l.index])).toEqual([["S1", 0], ["S2 ×10⁻¹", 1]]);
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
    // the band of the first data set (x1) and of the second (x10^-1)
    const labels = panel.payload.series.map((s) => s.label);
    const first = labels.indexOf("band lo95");
    expect((panel.payload.data[1 + first] as number[]).find((v) => v != null)).toBeCloseTo(0.1, 12);
    const last = labels.lastIndexOf("band lo95");
    expect((panel.payload.data[1 + last] as number[]).find((v) => v != null)).toBeCloseTo(0.1e-1, 14);
    expect(panel.bands).toHaveLength(4);
    // each band shades between its own hi and lo edge series (1-based uPlot positions are added by the plot)
    const b = panel.bands[0];
    expect(labels[b.hi]).toBe("band hi95");
    expect(labels[b.lo]).toBe("band lo95");
    expect(panel.looks[b.hi]).toEqual({ index: 0, edge: true });
    expect(panel.looks[panel.bands[2].hi].index).toBe(1);
  });
});

describe("residual strip", () => {
  const strip = residualPanel(input).panel!;

  it("has one zero line per data set, a step apart; cross sections share theirs", () => {
    expect(strip.refLines.map((l) => l.value)).toEqual(strip.zeros);
    expect(strip.zeros).toEqual([0, -strip.step]);
    expect(strip.yTicks.text).toEqual(["0", "0"]);
  });

  it("shifts each set's residuals onto its own zero line and keeps them clear of the next", () => {
    mock.curves.forEach((c, k) => {
      const zero = strip.zeros[k < 2 ? 0 : 1];
      const col = strip.payload.data[1 + k] as (number | null)[];
      const x = strip.payload.data[0] as number[];
      c.q.forEach((q, i) => {
        expect(col[x.indexOf(q)]).toBeCloseTo(c.residual[i] + zero, 9);
      });
      const finite = col.filter((v): v is number => v != null);
      expect(Math.max(...finite)).toBeLessThan(zero + strip.step / 2);
      expect(Math.min(...finite)).toBeGreaterThan(zero - strip.step / 2);
    });
    expect(strip.yRange[1]).toBeGreaterThan(0);
    expect(strip.yRange[0]).toBeLessThan(strip.zeros[1]);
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
  it("draws the nuclear SLD on the left axis and one magnetic line per data set on the right, in the data set's colour", () => {
    const panel = sldPanel(input)!;
    const axes = panel.payload.series.map((s) => s.axis ?? 0);
    // each data set has a +/- pair: its nuclear profile is their mean (left), its magnetic one half their difference (right)
    expect(axes.filter((a) => a === 1)).toHaveLength(2);
    expect(panel.y2Title).toBe("mSLD (10⁻⁶ Å⁻²)");
    const mag = panel.looks.filter((_, i) => panel.payload.series[i].axis === 1);
    expect(mag.map((l) => l.index)).toEqual([0, 1]);
    const chips = sldChips(input);
    expect(chips.map((c) => c.text).filter((t) => /magnetic/.test(t))).toEqual(["S1 magnetic", "S2 magnetic"]);
  });

  it("makes the chosen data set's magnetic line solid and heavy, the others thin and dashed", () => {
    const panel = sldPanel(input, { chosen: "S2", unit: "sld" })!;
    const idx = panel.payload.series.map((s, i) => (s.axis === 1 ? i : -1)).filter((i) => i >= 0);
    const [s1, s2] = idx.map((i) => panel.looks[i]);
    expect(s2.dashArray).toBeUndefined();
    expect(s1.dashArray).toBeDefined();
    expect(s2.width as number).toBeGreaterThan(s1.width as number);
  });

  it("shows the magnetic SLD in the chosen unit and leaves the stored values alone", () => {
    const before = JSON.stringify(input);
    const sld = sldPanel(input, { unit: "sld" })!;
    const kam = sldPanel(input, { unit: "kam" })!;
    const at = sld.payload.series.findIndex((s) => s.axis === 1);
    const a = (sld.payload.data[1 + at] as (number | null)[]).find((v) => v != null && v !== 0) as number;
    const b = (kam.payload.data[1 + at] as (number | null)[]).find((v) => v != null && v !== 0) as number;
    expect(b / a).toBeCloseTo(1 / 2.9104e-3, 1);
    expect(kam.y2Title).toBe("mSLD (kA/m)");
    expect(JSON.stringify(input)).toBe(before);
  });

  it("keys the line styles, not every line, once there are many data sets", () => {
    const z = [-50, 0, 100, 150];
    const sets = ["S1", "S2", "S3", "S4", "S5"];
    const many: WsPlotInput = {
      weighting: "dr",
      curves: sets.flatMap((set) => (["+", "-"] as const).map((spin) => ({ label: `file · R (${spin})`, spin, set, q: [0.01, 0.02], r: [1, 0.5], model: [1, 0.5] }))),
      sld: sets.flatMap((set) => (["+", "-"] as const).map((spin) => ({ set, spin, z, sld: [2e-6, spin === "+" ? 5e-6 : 3e-6, 0, 0] }))),
      rBands: [],
      sldBands: [],
    };
    const chips = sldChips(many).map((c) => c.text);
    expect(chips.length).toBeLessThanOrEqual(4);
    expect(chips).toContain("magnetic SLD of the chosen data set");
    expect(chips).toContain("magnetic SLD of the other data sets");
    // the plot still has every line: one shared nuclear line and five magnetic ones
    expect(sldPanel(many)!.payload.series.filter((s) => s.axis === 1)).toHaveLength(5);
  });

  const pair = (set: string, nuclear: number, mag: number) =>
    (["+", "-"] as const).flatMap((spin) => ({ set, spin, z: [-50, 0, 100, 150], sld: [2e-6, nuclear + (spin === "+" ? mag : -mag), 0, 0] }));
  const curvesOf = (sets: string[]) => sets.flatMap((set) => (["+", "-"] as const).map((spin) => ({ label: `f · R (${spin})`, spin, set, q: [0.01, 0.02], r: [1, 0.5], model: [1, 0.5] })));

  it("always draws the nuclear SLD in the plain ink and the magnetic SLD in the data set's colour, told apart in the key too", () => {
    const one: WsPlotInput = { weighting: "dr", curves: curvesOf(["S1"]), sld: pair("S1", 5e-6, 1e-6), rBands: [], sldBands: [] };
    const panel = sldPanel(one)!;
    const nuc = panel.payload.series.findIndex((s) => s.axis === 0);
    const mag = panel.payload.series.findIndex((s) => s.axis === 1);
    expect(panel.looks[nuc].ink).toBe(true);
    expect(panel.looks[mag].ink).toBe(false);
    const chips = sldChips(one);
    expect(chips.map((c) => !!c.ink)).toEqual([true, false]); // the key matches the lines
  });

  it("several data sets with their own nuclear profiles: the chosen one's is the ink, the others a muted dotted tint, the magnetic ones dashed", () => {
    const two: WsPlotInput = { weighting: "dr", curves: curvesOf(["S1", "S2"]), sld: [...pair("S1", 5e-6, 1e-6), ...pair("S2", 7e-6, 1e-6)], rBands: [], sldBands: [] };
    const panel = sldPanel(two, { chosen: "S2", unit: "sld" })!;
    const looks = (axis: number) => panel.looks.filter((_, i) => (panel.payload.series[i].axis ?? 0) === axis);
    const [n1, n2] = looks(0);
    expect(n1).toMatchObject({ muted: true, dashArray: [2, 3] });
    expect(n2.ink).toBe(true);
    const [m1, m2] = looks(1);
    expect(m1.dashArray).toEqual([6, 4]);
    expect(m2.dashArray).toBeUndefined();
    const chips = sldChips(two);
    expect(chips.filter((c) => c.muted).map((c) => c.dotted)).toEqual([true]);
  });

  it("gives a polarised model with no magnetism a small magnetic axis, 0 to 1 in 10^-6 A^-2, not an automatic range", () => {
    const none: WsPlotInput = { weighting: "dr", curves: curvesOf(["S1"]), sld: pair("S1", 5e-6, 0), rBands: [], sldBands: [] };
    expect(sldPanel(none, { unit: "sld" })!.y2Range).toEqual([-0.1, 1]);
    const kam = sldPanel(none, { unit: "kam" })!.y2Range as [number, number];
    expect(kam[1]).toBeCloseTo(1 / 2.9104e-3, 0);
    expect(sldPanel({ ...none, sld: pair("S1", 5e-6, 1e-6) })!.y2Range).toBeUndefined();
  });

  it("draws a band behind its profile", () => {
    const z = mock.sld_profiles[0].z;
    const flat = (v: number) => z.map(() => v);
    const bands = mock.sld_profiles.map((p) => ({ set: p.set, spin: p.spin as "+" | "-", z, lo95: flat(1), lo68: flat(2), median: flat(3), hi68: flat(4), hi95: flat(5) }));
    const panel = sldPanel({ ...input, sldBands: bands })!;
    // with a band on the spin profiles they stay the spin profiles the bands belong to
    expect(panel.bands).toHaveLength(8);
    expect(panel.payload.series).toHaveLength(4 * 5);
  });
});

describe("R(Q) model far below the data", () => {
  it("a model curve more than two decades under the smallest data point is not drawn, so the axis follows the data", () => {
    const first = input.curves[0];
    const n = first.q.length;
    const low = { ...input, curves: [{ ...first, model: first.model.map((_, i) => (i === 0 ? 1e-30 : first.r[i] ?? first.model[i])) }, ...input.curves.slice(1)] };
    const panel = rPanel(low)!;
    const model = panel.payload.data[2] as (number | null)[];
    expect(model[0]).toBeNull();
    expect(model.filter((v) => v !== null).length).toBeGreaterThan(n / 2);
  });
});
