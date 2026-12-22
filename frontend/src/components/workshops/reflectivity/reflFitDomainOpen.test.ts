import { describe, expect, it } from "vitest";

import type { WsLayer, WsModel, WsParam } from "../../../lib/reflWsModel";
import { startDomain } from "../../../lib/reflWsDomain";
import { makeModel } from "../reflworkspace/modelPane.testkit";
import { compile } from "../reflworkspace/reflWsCompile";
import { momentOfAngle, momentOfLayers } from "./reflFitDomainOpen";
import { decodeWsModel } from "./reflFitWsCodec";

const p = (value: number, vary = false, min: number | null = null, max: number | null = null): WsParam => ({ value, vary, min, max });
const chan = (spin: "+" | "-" | "+-" | "-+", i: number) => ({ channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin }, sample: "S1" as const });

/** A domain as PR 1982 wrote it: per-layer angles on the copy, and no `moment`. */
function oldDomain(angles: number[], vary = false): WsModel {
  const m = makeModel({ data: (["+", "+-", "-+", "-"] as const).map(chan) });
  const first = m.layers.map((l, i) => (i > 0 && i < m.layers.length - 1 ? { ...l, msld: p(1e-6) } : l));
  const d = startDomain({ ...m, layers: first });
  const mix = d.mixture!;
  const { moment: _m, ...rest } = mix;
  let k = 0;
  const layers: WsLayer[] = mix.layers.map((l, i) => (i > 0 && i < mix.layers.length - 1 ? { ...l, mangle: p(angles[k++ % angles.length], vary, 0, 180) } : l));
  return { ...d, mixture: { ...rest, layers } };
}
const reopen = (m: WsModel): WsModel => decodeWsModel(JSON.parse(JSON.stringify(m)));
const cos = (a: number) => Math.cos((a * Math.PI) / 180);
const sin = (a: number) => Math.sin((a * Math.PI) / 180);

describe("a factor and an angle that give the same intensities as an angle", () => {
  it("keeps cos and the size of sin of the old angle, for 1,000 angles", () => {
    for (let k = 0; k < 1000; k++) {
      const a = -540 + (k * 1080) / 1000 + 0.137;
      const m = momentOfAngle(a);
      expect(Math.abs(m.angle)).toBeLessThanOrEqual(90);
      expect(m.scale * cos(m.angle)).toBeCloseTo(cos(a), 9);
      expect(Math.abs(sin(m.angle))).toBeCloseTo(Math.abs(sin(a)), 9);
    }
  });
});

describe("opening a domain written with an angle per layer", () => {
  it("every magnetic layer at one angle: factor 1 and that angle, fixed, and the same request otherwise", () => {
    const opened = reopen(oldDomain([70, 70]));
    expect(opened.mixture?.domain).toBe(true);
    expect(opened.mixture?.moment?.scale).toMatchObject({ value: 1, vary: false });
    expect(opened.mixture?.moment?.angle).toMatchObject({ value: 70, vary: false });
    expect(opened.mixture?.note).toBeUndefined();
    const names = compile(opened).params.map((r) => r.name);
    expect(names).toContain("mix.moment_scale");
    expect(names.some((n) => /^B\.L\d+\.mangle$/.test(n))).toBe(false);
  });

  it("an angle beyond 90 becomes the reversed moment at that angle minus 180", () => {
    const a = reopen(oldDomain([120, 120])).mixture!.moment!;
    expect([a.scale.value, a.angle.value]).toEqual([-1, -60]);
    const b = reopen(oldDomain([-150, -150])).mixture!.moment!;
    expect([b.scale.value, b.angle.value]).toEqual([-1, 30]);
    const c = reopen(oldDomain([450, 450])).mixture!.moment!; // 450 = 90 degrees
    expect([c.scale.value, c.angle.value]).toEqual([1, 90]);
  });

  it("a single free angle stays free when it still can", () => {
    const one = oldDomain([40]);
    const layers = one.mixture!.layers.map((l, i) => (i === 1 ? { ...l, mangle: p(40, true, 10, 80) } : i === 2 ? { ...l, msld: p(0) } : l));
    const m = reopen({ ...one, mixture: { ...one.mixture!, layers } }).mixture!.moment!;
    expect(m.angle).toMatchObject({ value: 40, vary: true, min: 10, max: 80 });
  });

  it("layers at different angles open as an ordinary second stack with its ties and one sentence", () => {
    const opened = reopen(oldDomain([30, 100]));
    expect(opened.mixture?.domain).toBeUndefined();
    expect(opened.mixture?.moment).toBeUndefined();
    expect(opened.mixture?.note).toMatch(/ordinary second stack\.$/);
    expect(opened.mixture!.note!.match(/\./g)).toHaveLength(1);
    expect(opened.constraints.length).toBeGreaterThan(0);
    expect(opened.constraints.some((c) => c.id.startsWith("dom-tie"))).toBe(false);
    const rows = compile(opened).params;
    expect(rows.find((r) => r.name === "B.L1.mangle")?.value).toBe(30);
    expect(rows.find((r) => r.name === "B.L2.mangle")?.value).toBe(100);
    expect(rows.some((r) => r.name === "mix.moment_scale")).toBe(false);
  });

  it("a domain written with its factor and angle is read as it is", () => {
    const m = startDomain(makeModel({ data: (["+", "+-"] as const).map(chan) }));
    const set = { ...m, mixture: { ...m.mixture!, moment: { scale: p(-0.4, true, -1, 1), angle: p(25, false, 0, 90) } } };
    expect(reopen(set).mixture?.moment).toEqual(set.mixture.moment);
  });

  it("no magnetic layer: nothing changes any number, it opens as a domain", () => {
    const m = makeModel();
    const d = startDomain(m);
    const { moment: _m, ...rest } = d.mixture!;
    expect(momentOfLayers(d.mixture!.layers)?.scale.value).toBe(1);
    expect(reopen({ ...d, mixture: rest }).mixture?.domain).toBe(true);
  });
});
