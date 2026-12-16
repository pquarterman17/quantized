import { describe, expect, it, vi } from "vitest";
import { readAff, withHostedY } from "./hostedOwnY";
import { hostedReadMap } from "./originHostedLayers";
import { buildColumns } from "./plotdata";
import { readoutPlugin } from "./uplotPointerTools";
import type { DataStruct } from "./types";
import type { Readout } from "./uplotTools";

const ds = (meta: Record<string, unknown>): DataStruct => ({ time: [0, 1, 2], values: [[10, 5], [20, 6], [30, 7]], labels: ["A", "B"], units: ["", "K"], metadata: meta }) as never;

describe("hosted layers report their own value (F-1220)", () => {
  it("hostedReadMap numbers the hosted columns from `first` with each layer's map and own axis title", () => {
    const b = (unit: string) => ({ unit }) as never;
    const m = hostedReadMap(4, [{ fig: { y_title: "Own" } as never, map: { scale: 2, shift: 1 }, bound: [b("K"), b("K")] }, { fig: {} as never, map: { scale: 3, shift: 0 }, bound: [b("V")] }]);
    expect(m).toEqual({ 4: [2, 1, "Own"], 5: [2, 1, "Own"], 6: [3, 0, "V"] });
  });
  it("buildColumns tags exactly the hosted series; a plain dataset is left as it was", () => {
    const p = buildColumns(ds({ origin_overlay_hosted: { 1: [2, 1, "Own"] } }), null, null, [0, 1]);
    expect(p.series[0].hosted).toBeUndefined();
    expect(p.series[1].hosted).toEqual([2, 1, "Own"]);
    expect(buildColumns(ds({}), null, null, [0, 1]).series.some((s) => s.hosted)).toBe(false);
  });
  it("ignores a malformed map", () => {
    const p = buildColumns(ds({ origin_overlay_hosted: { 1: [0, 1, "x"], 0: "no" } }), null, null, [0, 1]);
    expect(p.series.some((s) => s.hosted)).toBe(false);
    expect(withHostedY({ series: [] } as never, ds({}), [])).toEqual({ series: [] });
  });
  it("readAff composes a curve's own offset over the hosted map", () => {
    expect(readAff(undefined)).toBeUndefined();
    expect(readAff({ aff: [2, 3] })).toEqual([2, 3]);
    expect(readAff({ hosted: [4, 5, ""] })).toEqual([4, 5]);
    expect(readAff({ aff: [2, 3], hosted: [4, 5, ""] })).toEqual([8, 13]); // drawn = 2 * (4 own + 5) + 3
  });
  it("the cursor readout takes the map back off and names the layer's axis", () => {
    const onReadout = vi.fn();
    const own = 25, drawn = 4 * own + 5;
    const u = { data: [[1], [drawn], [7]], cursor: { idx: 0, left: 10 }, series: [{}, { label: "Hosted", show: true }, { label: "Host", show: true }], posToVal: () => 1 };
    const disp = { series: [{ hosted: [4, 5, "Own Y"] }, {}], xAff: undefined, xTop: undefined };
    (readoutPlugin(onReadout, undefined, undefined, undefined, undefined, disp as never).hooks.setCursor as unknown as (u: unknown) => void)(u);
    const r: Readout = onReadout.mock.calls[0][0];
    expect(r.rows[0]).toMatchObject({ label: "Hosted", y: own, axis: "Own Y" });
    expect(r.rows[1].axis).toBeUndefined();
    expect(r.rows[1].y).toBe(7);
  });
  it("an unnamed layer axis reads 'its own Y'", () => {
    const onReadout = vi.fn();
    const u = { data: [[1], [9]], cursor: { idx: 0, left: 10 }, series: [{}, { label: "H", show: true }], posToVal: () => 1 };
    (readoutPlugin(onReadout, undefined, undefined, undefined, undefined, { series: [{ hosted: [1, 0, ""] }] } as never).hooks.setCursor as unknown as (u: unknown) => void)(u);
    expect(onReadout.mock.calls[0][0].rows[0].axis).toBe("its own Y");
  });
});
