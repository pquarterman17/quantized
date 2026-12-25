// Plot details > Labels: the labels on ONE curve's points (wave 53): what is written, which rows, number format, place, size, font, colour,
// angle and "avoid overlaps" with leader lines. Edits the draft's `labels` record; rules `lib/curveLabels.ts`. A plot-wide setting of an older
// file shows here as the curve's current labels until the curve gets a record of its own (the first edit writes it).

import type { SizePresetKind } from "../../../../lib/sizePresets";
import { useEffect, useState } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../../lib/api/figureRenderInfo";
import { categoricalLevels } from "../../../../lib/categorical";
import type { CurveLabelPosition, CurveLabelWhat, CurveLabels } from "../../../../lib/curveLabels";
import { cleanCurveLabels, LABEL_EVERY_MAX, LABEL_OFFSET, LABEL_POSITIONS, LABEL_SIZE } from "../../../../lib/pointLabelLayout";
import { textColumnEntries } from "../../../../lib/originTextColumnCells";
import { DEFAULT_TOP_N, MAX_TOP_N } from "../../../../lib/pointLabels";
import { useActiveDataset, useApp } from "../../../../store/useApp";
import PointLabelAvoidControls from "../../../Inspector/PointLabelAvoidControls";
import { NumberField } from "../../../primitives/NumberField";
import { Select } from "../../../primitives";
import { fontNote, fontOptions } from "../../../workshops/figurebuilder/TypographyPanel";
import ColorField from "../ColorField";
import { tabRow, type CurveTabProps } from "./curveTabProps";

const TEXT_PREFIX = "text:"; // a channel option is all digits, so the prefix cannot collide
const WHATS: { value: CurveLabelWhat | "off"; label: string }[] = [
  { value: "off", label: "No labels" },
  { value: "y", label: "Y value" },
  { value: "x", label: "X value" },
  { value: "xy", label: "(x, y)" },
  { value: "row", label: "Row number" },
  { value: "column", label: "A column" },
];
const ROWS = [
  { value: "all", label: "All points (crowded ones thinned)" },
  { value: "every", label: "Every n-th point" },
  { value: "selected", label: "Selected rows" },
  { value: "top", label: "Top N by |y|" },
];
const FORMATS = [
  { value: "auto", label: "Automatic" },
  { value: "fixed", label: "Fixed decimals" },
  { value: "sci", label: "Scientific" },
];
const PLACES: { value: CurveLabelPosition | "default"; label: string }[] = [
  { value: "default", label: "Up and right" },
  ...LABEL_POSITIONS.map((p) => ({ value: p, label: p === "centre" ? "Centre" : `${p[0].toUpperCase()}${p.slice(1)}` })),
];

export default function LabelsTab({ channel, style, setSeriesStyle }: CurveTabProps) {
  const active = useActiveDataset();
  const legacy = useApp((s) => s.pointLabels);
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((f) => live && setFonts(f), () => undefined); // offline: the list keeps "(plot's font)" and the current family
    return () => { live = false; };
  }, []);
  const own = style.labels === undefined ? null : cleanCurveLabels(style.labels);
  const cur: CurveLabels | null = own ?? (legacy && !(legacy.key === channel) ? { ...legacy } : null);
  const on = !!cur && cur.mode !== "off";
  const what: CurveLabelWhat = cur?.what ?? "column";
  const write = (next: CurveLabels | undefined) => setSeriesStyle(channel, { labels: next });
  /** A change: `patch` over the current record; an undefined value removes its key. */
  const edit = (patch: Partial<CurveLabels>, coalesce?: string) => {
    const merged: Record<string, unknown> = { ...(cur ?? { mode: "top", what: "y" }), ...patch };
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    setSeriesStyle(channel, { labels: merged as unknown as CurveLabels }, coalesce);
  };
  const data = active?.data;
  const columns = (data?.labels ?? []).map((name, i) => ({ value: String(i), label: data && categoricalLevels(data, i) ? `${name} (text)` : name }));
  const textColumns = data ? textColumnEntries(data).map(([name]) => ({ value: TEXT_PREFIX + name, label: `${name} (text column)` })) : [];
  const source = cur?.text !== undefined ? TEXT_PREFIX + cur.text : cur?.key !== undefined ? String(cur.key) : "";
  const numeric = what !== "row" && !(what === "column" && (cur?.text !== undefined || (cur?.key !== undefined && !!data && !!categoricalLevels(data, cur.key))));
  const note = fontNote(fonts, cur?.font);
  const num = (label: string, title: string, unit: string, value: number | undefined, ok: (n: number) => boolean, key: keyof CurveLabels, ph: string, off?: string, presets?: SizePresetKind) => (
    <NumberField
      presets={presets}
      aria-label={label} title={off ?? title} disabled={!!off} unit={unit} width={52} placeholder={ph} value={value !== undefined ? String(value) : ""}
      onChange={(v) => {
        const n = Number(v);
        if (v.trim() === "") edit({ [key]: undefined });
        else if (Number.isFinite(n) && ok(n)) edit({ [key]: n });
      }}
    />
  );
  return (
    <div role="group" aria-label="Point labels" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={tabRow} title={legacy ? "This graph also has the graph-wide labels of an older file; the first change here gives this curve its own." : undefined}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Write</span>
        <Select
          aria-label="Label text" value={on ? what : "off"} options={WHATS}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "off") write(legacy ? { mode: "off" } : undefined);
            else edit({ mode: cur && cur.mode !== "off" ? cur.mode : "top", what: v as CurveLabelWhat });
          }}
        />
        {on && what === "column" && (
          <Select
            aria-label="Label column" value={source} options={[{ value: "", label: "Pick a column" }, ...columns, ...textColumns]}
            onChange={(e) => {
              const v = e.target.value;
              if (v.startsWith(TEXT_PREFIX)) edit({ text: v.slice(TEXT_PREFIX.length), key: undefined });
              else edit({ key: v === "" ? undefined : Number(v), text: undefined });
            }}
          />
        )}
      </div>
      {on && cur && (
        <>
          <div style={tabRow}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Which points</span>
            <Select aria-label="Which points" value={cur.mode} options={ROWS} onChange={(e) => edit({ mode: e.target.value as CurveLabels["mode"] })} />
            {cur.mode === "top" && num("Top N", `The N points furthest from zero in |y| (1 to ${MAX_TOP_N})`, "N", cur.topN ?? DEFAULT_TOP_N, (n) => Number.isInteger(n) && n >= 1 && n <= MAX_TOP_N, "topN", String(DEFAULT_TOP_N))}
            {cur.mode === "every" && num("Every n-th", `The first point and then every n-th (2 to ${LABEL_EVERY_MAX})`, "every", cur.every, (n) => Number.isInteger(n) && n >= 2 && n <= LABEL_EVERY_MAX, "every", "2")}
          </div>
          <div style={tabRow} title={numeric ? undefined : "A text or row label has no number format."}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Number format</span>
            <Select aria-label="Label format" disabled={!numeric} value={cur.fmt ?? "auto"} options={FORMATS} onChange={(e) => edit({ fmt: e.target.value === "auto" ? undefined : (e.target.value as CurveLabels["fmt"]) })} />
            <NumberField
              aria-label="Label decimals" title="Decimals (0 to 8; 2 when empty); automatic writes 6 significant figures" unit="dec" width={48}
              disabled={!numeric || (cur.fmt ?? "auto") === "auto"} placeholder="2" value={cur.digits !== undefined ? String(cur.digits) : ""}
              onChange={(v) => {
                const n = Number(v);
                if (v.trim() === "") edit({ digits: undefined });
                else if (Number.isInteger(n) && n >= 0 && n <= 8) edit({ digits: n });
              }}
            />
          </div>
          <div style={tabRow}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Position</span>
            <Select
              aria-label="Label position" value={cur.position ?? "default"} options={PLACES}
              title={cur.avoid ? "With Avoid overlaps on, the placement picks the slot." : undefined} disabled={!!cur.avoid}
              onChange={(e) => edit({ position: e.target.value === "default" ? undefined : (e.target.value as CurveLabelPosition) })}
            />
            {num("Label offset", `Distance from the point, points (${LABEL_OFFSET.min} to ${LABEL_OFFSET.max}; ${LABEL_OFFSET.dflt} when empty)`, "pt away", cur.offset, (n) => n >= LABEL_OFFSET.min && n <= LABEL_OFFSET.max, "offset", String(LABEL_OFFSET.dflt), undefined, "gap")}
          </div>
          <div style={tabRow}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Size and angle</span>
            {num("Label size", `Text size, points (${LABEL_SIZE.min} to ${LABEL_SIZE.max}; the small label size when empty)`, "pt", cur.size, (n) => n >= LABEL_SIZE.min && n <= LABEL_SIZE.max, "size", "7", undefined, "font")}
            {num("Label angle", "Rotation in degrees, counter-clockwise (-90 to 90)", "deg", cur.angle, (n) => n >= -90 && n <= 90, "angle", "0", cur.avoid ? "With Avoid overlaps on, the placement picks the slot and the labels stay level." : undefined)}
          </div>
          <div style={tabRow}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }}>Font</span>
            <Select
              aria-label="Label font" style={{ maxWidth: 220 }} value={cur.font ?? ""}
              options={fontOptions(fonts, cur.font).map((o) => (o.value === "" ? { ...o, label: "(plot's font)" } : o))}
              onChange={(e) => edit({ font: e.target.value || undefined })}
            />
          </div>
          {note && <div role="status" className="qzk-ds-meta qzk-msg">{note}</div>}
          <ColorField label="Colour" value={cur.color} onChange={(c) => edit({ color: c })} autoLabel="The curve's colour" />
          <PointLabelAvoidControls avoid={cur.avoid} onChange={(avoid) => edit({ avoid })} />
          <div className="qzk-ds-meta">Rows excluded or filtered out are not labelled. Labels are not drawn on a waterfall, with a group, facet or second Y axis, or with turned bars.</div>
        </>
      )}
    </div>
  );
}
