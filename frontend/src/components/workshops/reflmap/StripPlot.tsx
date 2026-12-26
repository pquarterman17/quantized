// One sample angle: its counts per second across the detector, the band
// (shaded), the window edges and the background line fitted under the beam.

import { useMemo } from "react";

import type { ReflMapAngle } from "../../../lib/api/reflMap";
import type { PlotPayload } from "../../../lib/plotdata";
import type { RefLine } from "../../../lib/types";
import SmallUPlot from "../SmallUPlot";
import type { Frame } from "./mapFrames";
import type { BandGeometry } from "./reflMapModel";
import Icon from "../../primitives/Icon";
import { CLOSE } from "../../../lib/glyphPaths";

const LOOKS = [{ index: 0, width: 1, step: true }, { index: 1, width: 2, step: true }];
const fmt = (v: number): string => (Math.abs(v) >= 1e5 ? v.toExponential(2) : Number(v.toPrecision(3)).toString());

export default function StripPlot({ frame, angle, geo, view, onClose }: {
  frame: Frame;
  angle: ReflMapAngle;
  geo: BandGeometry;
  view: readonly [number, number];
  onClose: () => void;
}) {
  const { payload, yRange } = useMemo(() => {
    const two = 2 * angle.omega;
    const lo = angle.left?.[0] ?? angle.right?.[0];
    const hi = angle.right?.[1] ?? angle.left?.[1];
    const line = Array.from(frame.x, (x, i) => {
      if (angle.density === undefined || lo === undefined || hi === undefined || x < lo - two - 1e-6 || x > hi - two + 1e-6) return null;
      const width = Math.abs(frame.x[Math.min(i + 1, frame.x.length - 1)] - frame.x[Math.max(i - 1, 0)]) / (i && i < frame.x.length - 1 ? 2 : 1);
      const y = (angle.density + (angle.slope ?? 0) * (x - angle.centre)) * width;
      return y > 0 ? y : null;
    });
    // A log axis has no zero: an empty channel is drawn on the bottom of the axis, under every
    // counted one and under the background line, so an empty region cannot look like signal.
    const shown = [...frame.rate, ...line].filter((v): v is number => v !== null && v > 0);
    const floor = shown.length ? 10 ** Math.floor(Math.log10(Math.min(...shown)) - 0.3) : 0.1;
    const top = shown.length ? 2 * Math.max(...shown) : 1;
    const payload: PlotPayload = {
      data: [Array.from(frame.x), Array.from(frame.rate, (v) => (v > 0 ? v : floor)), line],
      series: [{ label: "Counts", unit: "" }, { label: "Background", unit: "" }],
      xLabel: "2θ − 2ω", xUnit: "°", yTitle: "counts/s",
    };
    return { payload, yRange: [floor, top] as const };
  }, [frame, angle]);
  const c = angle.centre;
  const shades = useMemo(() => [{ from: c - geo.half, to: c + geo.half }], [c, geo.half]);
  const lines = useMemo<RefLine[]>(
    () => [-1, 1].flatMap((s) => [geo.half + geo.gap, geo.half + geo.gap + geo.win].map((d, i) => ({ id: `w${s}${i}`, axis: "x" as const, value: c + s * d })))
      .filter((l) => l.value > view[0] && l.value < view[1]), // no "off-scale" labels in the small plot
    [c, geo.half, geo.gap, geo.win, view],
  );
  return (
    <section className="qzk-rm-strip" aria-label="One sample angle">
      <div className="qzk-rm-stripbar">
        <span>ω = {angle.omega.toFixed(3)}°</span>
        {angle.included
          ? <span className="qzk-rm-faint" title="Counts per second in the band and the background taken off them; a channel with no counts sits on the bottom of the axis.">signal {fmt(angle.signal ?? 0)} counts/s, background {fmt(angle.background ?? 0)} counts/s</span>
          : <span className="qzk-rm-warn">Left out: {angle.reason}</span>}
        <button type="button" className="qzk-rm-x" aria-label="Close the strip plot" title="Close this graph." onClick={onClose}><Icon d={CLOSE} /></button>
      </div>
      <SmallUPlot payload={payload} yLog yRange={yRange} compact label="Counts across the detector at one sample angle" height={160} xRange={view} shades={shades} refLines={lines} looks={LOOKS} />
    </section>
  );
}
