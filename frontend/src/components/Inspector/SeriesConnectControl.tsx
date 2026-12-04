// How a curve's points are joined: none, straight, spline, monotone, B-spline, a step (before / middle /
// after) or segments of 2 or 3 points (plan item 55, Origin's Line > Connect). On the Line tab of the
// curve popup and in the Inspector's Series style card; both write the same keys (`connect`, `step`,
// `width` for "none"), so the Figure Builder's step mode and the plot-type gallery read what is set here.
// The canvas draws each kind in `lib/connectCurve.ts`, the export in `calc/figure_connect.py`.

import { CONNECT_CHOICES, FITTED_KINDS, connectChoiceOf, connectPatch, type ConnectChoice } from "../../lib/connectKinds";
import { connectRefusal } from "../../lib/connectCurve";
import { marksFailed, useMarksVersion } from "../../lib/marksLoader";
import { ownXKey } from "../../lib/perSeriesX";
import type { ConnectKind, SeriesStyle } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { Select } from "../primitives";
import { useEffectiveComposition } from "../Stage/useEffectiveComposition";
import { ARRANGEMENT_NOTICES } from "./seriesArrangementNotice";

interface Props {
  channel: number;
  style: SeriesStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;
const note = { marginTop: 4, color: "var(--warn, var(--text-faint))", whiteSpace: "normal" } as const;

const NAMES: Record<ConnectKind, string> = { spline: "A spline", monotone: "A monotone curve", bspline: "A B-spline", segments2: "", segments3: "" };

export default function SeriesConnectControl({ channel, style, setSeriesStyle: apply }: Props) {
  const active = useApp((s) => s.datasets.find((d) => d.id === s.activeId) ?? null);
  const data = active?.data;
  const xKey = useApp((s) => s.xKey);
  const setStatus = useApp((s) => s.setStatus);
  const notice = ARRANGEMENT_NOTICES[useEffectiveComposition(active)?.kind ?? ""];
  useMarksVersion(); // the "could not load" notice appears when the load settles
  const choice = connectChoiceOf(style);
  const kind = style.connect;
  // The series' OWN X (a multi-X sheet pairs each Y with its own).
  const ownX = active && data ? ownXKey(active, xKey, channel) : null;
  const xs = data ? (ownX == null ? data.time : data.values.map((r) => r[ownX])) : [];
  const ys = data ? data.values.map((r) => r[channel]) : [];
  const tooLong = !!data && connectRefusal("bspline", xs, ys) === "long"; // the cap counts finite rows, whatever the kind
  const refusal = kind && data ? connectRefusal(kind, xs, ys) : null;
  // Too many rows: a fitted curve is not offered (kept in the list only while it is the current choice).
  const options = CONNECT_CHOICES.filter((o) => !(tooLong && o.value !== choice && (FITTED_KINDS as readonly string[]).includes(o.value)));
  const pick = (c: ConnectChoice) => {
    apply(channel, connectPatch(c, style));
    if (notice && c !== "none" && c !== "straight" && !c.startsWith("step-")) setStatus(notice.text);
  };
  return (
    <>
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Connect</span>
        <Select aria-label="Line connect" options={options.map((o) => ({ value: o.value, label: o.label }))} value={choice}
          onChange={(e) => pick(e.target.value as ConnectChoice)} />
      </div>
      {tooLong && !kind && (
        <div className="qzk-ds-meta" role="status" style={note}>
          A spline, a monotone curve and a B-spline are not offered above 20,000 points (the rows are denser than the pixels).
        </div>
      )}
      {notice && !notice.sizeOnly && kind && (
        <div className="qzk-ds-meta" role="status" style={note}>{notice.text}</div>
      )}
      {(refusal === "loop" || refusal === "long") && kind && (
        <div className="qzk-ds-meta" role="status" style={note}>
          {refusal === "long"
            ? `${NAMES[kind]} is not drawn above 20,000 points (the rows are denser than the pixels): this series is drawn with straight segments.`
            : `X is not strictly monotonic here (a loop or repeated X), so this series is drawn with straight segments in row order — ${NAMES[kind].toLowerCase()} needs X to be a single-valued function. A B-spline has no such limit.`}
        </div>
      )}
      {marksFailed() && kind && (
        <div className="qzk-helptext" role="status" style={note}>
          The curve code could not be loaded, so this series is drawn plain. Reload to retry.
        </div>
      )}
    </>
  );
}
