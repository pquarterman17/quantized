// A hosted Origin layer's curves (lib/originHostedLayers.ts, F-1173) are DRAWN on the host's Y by an exact linear map, but they belong to
// their own layer's Y axis: the hover readout and the region statistics report the layer's own value, in its own axis' name (F-1220). The map
// rides the overlay's `origin_overlay_hosted` (column -> [scale, shift, own axis title]) and lands on the series as `hosted`; `readAff` is the
// whole map from the drawn value back to the data (a curve's own offset and factor, `aff`, composed with this one).

import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

declare module "./plotdata" {
  interface PlotSeriesSpec {
    /** Drawn at `v * [0] + [1]` on the host's Y (a hosted Origin layer); `[2]` names the layer's own Y axis ("" = unnamed). */
    hosted?: [number, number, string];
  }
}

/** `payload` whose series (one per `channels`, in order) carry the hosted maps of `ds`; the same object when `ds` has none. */
export function withHostedY(payload: PlotPayload, ds: DataStruct, channels: readonly number[]): PlotPayload {
  const raw = ds.metadata?.origin_overlay_hosted as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== "object" || payload.series.length < channels.length) return payload;
  const series = payload.series.map((s, i) => {
    const h = raw[String(channels[i])];
    return Array.isArray(h) && Number.isFinite(h[0]) && h[0] !== 0 && Number.isFinite(h[1]) ? { ...s, hosted: [h[0], h[1], typeof h[2] === "string" ? h[2] : ""] as [number, number, string] } : s;
  });
  return { ...payload, series };
}

/** `[f, o]` with drawn = `own * f + o` for a series: its curve offset (`aff`) over its hosted map; undefined when it has neither. */
export function readAff(s: { aff?: [number, number]; hosted?: [number, number, string] } | undefined): [number, number] | undefined {
  if (!s?.hosted) return s?.aff;
  const [f, o] = s.hosted;
  return s.aff ? [s.aff[0] * f, s.aff[0] * o + s.aff[1]] : [f, o];
}
