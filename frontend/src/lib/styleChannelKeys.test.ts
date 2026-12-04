// The guard of `styleChannelRemap`: every numeric key of a `SeriesStyle` (and of its nested records) is classified as "names a column" or "a
// plain number". The Record types make `tsc -b` fail when a new numeric key is added and not listed here, so the next field that holds a
// column index cannot be forgotten by the one remap every worksheet action runs; the runtime half proves each "column" key really follows.
import { describe, expect, it } from "vitest";

import { remapChannel } from "./channelRemap";
import type { CurveLabels } from "./curveLabels";
import type { ErrorBarStyle, HistBins, SeriesStyle, VectorSpec } from "./seriesStyleTypes";
import { remapOneStyle, STYLE_COLUMN_KEYS } from "./styleChannelRemap";

type NumKeys<T> = { [K in keyof T]-?: number extends Extract<NonNullable<T[K]>, number> ? K : never }[keyof T];
type Kind = "column" | "number";
type Path<P extends string, T> = `${P}.${Extract<NumKeys<T>, string>}`;

const KINDS: Record<
  | Extract<NumKeys<SeriesStyle>, string>
  | Path<"labels", CurveLabels>
  | Path<"vectors", VectorSpec>
  | Path<"errorBar", ErrorBarStyle>
  | Path<"hist", HistBins>
  | "fill.vs"
  | `originPt.${"width" | "markerSize"}`,
  Kind
> = {
  width: "number", markerSize: "number", colorBy: "column", logOffset: "number", xOffset: "number", yOffset: "number", xFactor: "number", yFactor: "number", barGap: "number", barValueDigits: "number", barValueSize: "number",
  markerAlpha: "number", markerEdgeWidth: "number", jitterX: "number", jitterY: "number", markerEvery: "number", markerTextSize: "number", markerTextFrom: "column", rampRank: "number", sizeBy: "column",
  sizeMin: "number", sizeMax: "number", dropWidth: "number", dropEvery: "number", rugLength: "number", rugOpacity: "number", symbolGap: "number", lineAlpha: "number", doubleLine: "number",
  fillAlpha: "number", patternWidth: "number", patternGap: "number", edgeWidth: "number", barWidth: "number", fillBase: "number",
  "fill.vs": "column",
  "labels.key": "column", "labels.topN": "number", "labels.every": "number", "labels.digits": "number", "labels.offset": "number", "labels.size": "number", "labels.angle": "number",
  "vectors.x2": "column", "vectors.y2": "column", "vectors.angle": "column", "vectors.mag": "column", "vectors.colorBy": "column", "vectors.factor": "number",
  "vectors.width": "number", "vectors.headLen": "number", "vectors.headWid": "number",
  "errorBar.cap": "number", "errorBar.width": "number",
  "hist.begin": "number", "hist.end": "number", "hist.width": "number",
  "originPt.width": "number", "originPt.markerSize": "number",
};

describe("every numeric key of a SeriesStyle is classified", () => {
  it("the keys that name a column are exactly the ones the remap follows", () => {
    expect(Object.keys(KINDS).filter((k) => KINDS[k as keyof typeof KINDS] === "column").sort()).toEqual([...STYLE_COLUMN_KEYS].sort());
  });

  it("each of them follows an insert, and each drops (or alone drops) with its column", () => {
    const up = (c: number) => remapChannel(c, { inserted: 0 });
    const gone = (c: number) => remapChannel(c, 5); // column 5 removed
    const full = {
      sizeBy: 5, colorBy: 5, markerTextFrom: 5, fill: { vs: 5 }, labels: { mode: "all", what: "column", key: 5 },
      vectors: { form: "xyxy", x2: 5, y2: 5, colorBy: 5 },
    } as SeriesStyle;
    const moved = remapOneStyle(full, up);
    expect([moved.sizeBy, moved.colorBy, moved.markerTextFrom, (moved.fill as { vs: number }).vs, moved.labels?.key, moved.vectors?.x2, moved.vectors?.y2, moved.vectors?.colorBy]).toEqual(Array(8).fill(6));
    expect(remapOneStyle(full, gone)).toEqual({});
    const amArrow = { vectors: { form: "xyam", angle: 2, mag: 3, colorBy: 5 }, sizeBy: 2 } as SeriesStyle;
    expect(remapOneStyle(amArrow, gone)).toEqual({ vectors: { form: "xyam", angle: 2, mag: 3 }, sizeBy: 2 });
    expect(remapOneStyle({ vectors: { form: "xyam", angle: 5, mag: 3 } } as SeriesStyle, gone)).toEqual({});
  });

  it("an unchanged style is the same object (nothing is copied on a no-op)", () => {
    const s: SeriesStyle = { width: 2, sizeBy: 1, vectors: { form: "xyxy", x2: 1, y2: 2 } };
    expect(remapOneStyle(s, (c) => c)).toBe(s);
  });
});
