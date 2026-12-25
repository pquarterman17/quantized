// Inspector card: point labels of the FIRST curve (gap audit 8, LBL; per curve since wave 53). Pick what is written (a column, the Y or X value,
// "(x, y)" or the row number) and which points: all (crowded ones thinned), every n-th, the rows selected in the worksheet, or the top N by |y|.
// Every other curve, and every other setting (format, place, size, font, colour, angle), is in the curve's Plot details > Labels tab; a
// plot-wide setting of an older file shows here as the first curve's. OFF by default, saved with the graph, drawn in the live plot and the vector
// export from one layout (lib/pointLabelLayout.ts). The card shows that layout's own message: why nothing is drawn, or how many crowded labels
// were left out. With a label column set the hover readout also shows the row number and the label value.

import { categoricalLevels } from "../../lib/categorical";
import { textColumnEntries } from "../../lib/originTextColumnCells";
import type { CurveLabels, CurveLabelWhat } from "../../lib/curveLabels";
import { cleanCurveLabels, layoutMessage } from "../../lib/pointLabelLayout";
import { DEFAULT_TOP_N, MAX_TOP_N, POINT_LABEL_MODE_NAMES, POINT_LABEL_MODES } from "../../lib/pointLabels";
import { shownCurves } from "../../lib/shownCurves";
import { setCurveLabels } from "../../store/curveLabels";
import { useActiveDataset, useApp } from "../../store/useApp";
import { usePointLabelLayout } from "../Stage/usePointLabelLayout";
import PointLabelAvoidControls from "./PointLabelAvoidControls";
import Card from "../primitives/Card";
import { Select } from "../primitives";

const TEXT_PREFIX = "text:"; // a channel option is all digits, so the prefix cannot collide

const WHAT_PREFIX = "@"; // a channel option is all digits, so the prefix cannot collide
const WHATS: { value: string; label: string }[] = [
  { value: `${WHAT_PREFIX}y`, label: "Y value" },
  { value: `${WHAT_PREFIX}x`, label: "X value" },
  { value: `${WHAT_PREFIX}xy`, label: "(x, y)" },
  { value: `${WHAT_PREFIX}row`, label: "Row number" },
];

export default function PointLabelsCard() {
  const active = useActiveDataset();
  const legacy = useApp((s) => s.pointLabels);
  const yKeys = useApp((s) => s.yKeys), xKey = useApp((s) => s.xKey), seriesOrder = useApp((s) => s.seriesOrder), hiddenChannels = useApp((s) => s.hiddenChannels);
  const shown = active ? shownCurves(active.data, { yKeys, xKey, seriesOrder, hiddenChannels }, active.channelRoles) : [];
  const first = shown[0];
  const own = useApp((s) => (first === undefined ? undefined : s.seriesStyles[first]?.labels));
  const cur: CurveLabels | null = (own === undefined ? null : cleanCurveLabels(own)) ?? (legacy && legacy.key !== first ? { ...legacy } : null);
  const spec = cur && cur.mode !== "off" ? cur : null;
  const selection = useApp((s) => s.selection);
  const encoding = useApp((s) => s.plotWindows.find((w) => w.id === s.focusedWindowId)?.document?.bindings.encoding);
  const layout = usePointLabelLayout(active, selection, encoding);
  const message = spec ? layoutMessage(layout) : null;
  const data = active?.data;
  const columns = (data?.labels ?? []).map((name, i) => ({
    value: String(i),
    label: data && categoricalLevels(data, i) ? `${name} (text)` : name,
  }));
  // Text columns kept as a sidecar (CSV / Excel import) have no channel index: listed by name, marked.
  const textColumns = data ? textColumnEntries(data).map(([name]) => ({ value: TEXT_PREFIX + name, label: `${name} (text column)` })) : [];
  const write = (next: CurveLabels | null) => first !== undefined && setCurveLabels(first, next, shown);
  const sourceValue = !spec ? "" : spec.what && spec.what !== "column" ? WHAT_PREFIX + spec.what : spec.text !== undefined ? TEXT_PREFIX + spec.text : String(spec.key ?? "");
  const rest = (c: CurveLabels): CurveLabels => ({ ...c, what: undefined, key: undefined, text: undefined } as CurveLabels);
  return (
    <Card title="Point labels" count={spec ? 1 : undefined} defaultOpen={false}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <label className="qzk-field-lbl">
          Label column
          <Select
            aria-label="Label column"
            options={[{ value: "", label: "None (off)" }, ...WHATS, ...columns, ...textColumns]}
            value={sourceValue}
            onChange={(e) => {
              const v = e.target.value;
              const base = spec ? rest(spec) : { mode: "top" as const, topN: DEFAULT_TOP_N };
              let source: Partial<CurveLabels>;
              if (v === "") return write(null);
              if (v.startsWith(WHAT_PREFIX)) source = { what: v.slice(1) as CurveLabelWhat };
              else if (v.startsWith(TEXT_PREFIX)) source = { what: "column", text: v.slice(TEXT_PREFIX.length) };
              else source = { what: "column", key: Number(v) };
              write(clean({ ...base, topN: base.topN ?? DEFAULT_TOP_N, ...source }));
            }}
          />
        </label>
        {spec && (
          <>
            <label className="qzk-field-lbl">
              Label
              <Select
                aria-label="Which points"
                options={[...(spec.mode === "every" ? [{ value: "every", label: "Every n-th point (set in Format curves)" }] : []), ...POINT_LABEL_MODES.map((m) => ({ value: m, label: POINT_LABEL_MODE_NAMES[m] }))]}
                value={spec.mode}
                onChange={(e) => write(clean({ ...spec, mode: e.target.value as CurveLabels["mode"] }))}
              />
            </label>
            {spec.mode === "top" && (
              <label className="qz-hint" style={{ display: "flex", gap: 8, alignItems: "center", fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" }}>
                N
                <input
                  type="number"
                  className="qz-input qz-num"
                  aria-label="Top N"
                  min={1}
                  max={MAX_TOP_N}
                  step={1}
                  value={spec.topN ?? DEFAULT_TOP_N}
                  style={{ width: 72 }}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    if (Number.isFinite(n) && n >= 1 && n <= MAX_TOP_N) write(clean({ ...spec, topN: n }));
                  }}
                />
              </label>
            )}
            <PointLabelAvoidControls avoid={spec.avoid} onChange={(avoid) => write(clean({ ...spec, avoid }))} />
            <div className="qz-hint" style={{ color: "var(--text-dim)", fontSize: 11 }}>
              This is the first curve; each curve has its own in Format curves. Rows excluded or filtered out are not labelled. Hover shows the row number and label.
            </div>
            {message && (
              <div role="status" className="qz-hint" style={{ color: "var(--text-dim)", fontSize: 11 }}>
                {message}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

/** A record without its undefined keys (a removed option must not stay as `key: undefined`). */
function clean(c: CurveLabels): CurveLabels {
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as unknown as CurveLabels;
}
