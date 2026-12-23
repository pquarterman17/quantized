// One sample angle: its counts per second across the detector, the band
// (shaded), the window edges and the background line fitted under the beam.

import { useMemo } from "react";

import type { ReflMapAngle } from "../../../lib/api/reflMap";
import type { PlotPayload } from "../../../lib/plotdata";
import type { RefLine } from "../../../lib/types";
import SmallUPlot from "../SmallUPlot";
import type { Frame } from "./mapFrames";
import type { BandGeometry } from "./reflMapModel";

const LOOKS = [{ index: 0, width: 1 }, { index: 1, width: 2 }];
const fmt = (v: number): string => (Math.abs(v) >= 1e5 ? v.toExponential(2) : Number(v.toPrecision(3)).toString());

export default function StripPlot({ frame, angle, geo, view, onClose }: {
  frame: Frame;
  angle: ReflMapAngle;
  geo: BandGeometry;
  view: readonly [number, number];
  onClose: () => void;
}) {
  const payload = useMemo<PlotPayload>(() => {
    const two = 2 * angle.omega;
    const lo = angle.left?.[0] ?? angle.right?.[0];
    const hi = angle.right?.[1] ?? angle.left?.[1];
    const line = Array.from(frame.x, (x, i) => {
      if (angle.density === undefined || lo === undefined || hi === undefined || x < lo - two - 1e-6 || x > hi - two + 1e-6) return null;
      const width = Math.abs(frame.x[Math.min(i + 1, frame.x.length - 1)] - frame.x[Math.max(i - 1, 0)]) / (i && i < frame.x.length - 1 ? 2 : 1);
      const y = (angle.density + (angle.slope ?? 0) * (x - angle.centre)) * width;
      return y > 0 ? y : null;
    });
    return {
      data: [Array.from(frame.x), Array.from(frame.rate, (v) => (v > 0 ? v : null)), line],
      series: [{ label: "Counts", unit: "" }, { label: "Background", unit: "" }],
      xLabel: "2θ − 2ω", xUnit: "°", yTitle: "counts/s",
    };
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
          ? <span className="qzk-rm-faint" title="Counts per second in the band and the background taken off them; channels with no counts are not drawn.">signal {fmt(angle.signal ?? 0)}, background {fmt(angle.background ?? 0)}</span>
          : <span className="qzk-rm-warn">Left out: {angle.reason}</span>}
        <button type="button" className="qzk-rm-x" aria-label="Close the strip plot" title="Close this plot." onClick={onClose}>✕</button>
      </div>
      <SmallUPlot payload={payload} yLog compact label="Counts across the detector at one sample angle" height={160} xRange={view} shades={shades} refLines={lines} looks={LOOKS} />
    </section>
  );
}
