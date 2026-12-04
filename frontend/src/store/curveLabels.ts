// The point-label record of one curve, written from the right panel's "Point labels" card (wave 53): the card reads and writes the FIRST shown
// curve, as the curve popup's Labels tab does for any curve. A plot-wide setting of an older file (`pointLabels`) is the default of every curve
// without a record; the first write turns it into one record per shown curve (so the picture stays) and clears it, so what the file says is only
// ever one thing. One undo step.

import type { CurveLabels } from "../lib/curveLabels";
import { useApp } from "./useApp";

/** Set (or, with null, clear) the labels of `channel`; `shown` are the plot's drawn channels, which the plot-wide setting is carried onto. */
export function setCurveLabels(channel: number, next: CurveLabels | null, shown: readonly number[]): void {
  const s = useApp.getState();
  const legacy = s.pointLabels;
  s.recordHistory("point labels");
  const styles = { ...s.seriesStyles };
  if (legacy) {
    for (const c of shown) {
      // The plot-wide label column never labelled its own curve: it stays without labels.
      if (c !== channel && !styles[c]?.labels && legacy.key !== c) styles[c] = { ...styles[c], labels: { ...legacy } };
    }
  }
  const { labels: _old, ...rest } = styles[channel] ?? {};
  void _old;
  const labels = next ?? (legacy ? ({ mode: "off" } as CurveLabels) : undefined);
  if (labels) styles[channel] = { ...rest, labels };
  else if (Object.keys(rest).length) styles[channel] = rest;
  else delete styles[channel];
  useApp.setState({ seriesStyles: styles, pointLabels: null });
}
