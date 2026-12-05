// The dash of a curve's line beyond solid / dashed / dotted (plan item 55, Origin's Line > Style): the eight
// kinds Origin lists and a custom list of on / off lengths in points. Writes the same `line` key the three
// quick buttons write, plus `dash` for a custom list; the lengths are `lib/dashList.ts` (screen, legend and export).

import { useEffect, useState } from "react";

import { DASH_KINDS, DASH_NAMES, MAX_DASH_ENTRIES, MAX_DASH_PT, parseDashText } from "../../lib/dashListUi";
import type { LineStyle, SeriesStyle } from "../../lib/types";
import IconSelect from "../primitives/IconSelect";
import { dashOptions } from "../primitives/iconPictures";

interface Props {
  channel: number;
  style: SeriesStyle;
  /** The dash the canvas draws (the auto cycle resolved), so the picker shows what is drawn. */
  drawnLine: LineStyle;
  setSeriesStyle: (channel: number, patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

const DASH_OPTIONS = dashOptions(DASH_KINDS, DASH_NAMES);
const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;

export default function SeriesDashControl({ channel, style, drawnLine, setSeriesStyle }: Props) {
  const list = Array.isArray(style.dash) ? style.dash : undefined;
  const text = list ? list.join(" ") : "";
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const parsed = parseDashText(draft);
  const bad = draft.trim() !== "" && parsed === null;
  const custom = drawnLine === "custom";
  return (
    <div style={row}>
      <span className="qzk-field-lbl" style={{ margin: 0 }}>Dash</span>
      <IconSelect
        aria-label="Dash pattern"
        options={DASH_OPTIONS}
        value={drawnLine}
        onChange={(v) => {
          const kind = v as LineStyle;
          // Custom starts from a visible list so the choice shows at once.
          setSeriesStyle(channel, kind === "custom" ? { line: "custom", dash: list ?? [6, 3] } : { line: kind, dash: list }); // any kind drops the marker of Origin's lengths; an own list waits for Custom
        }}
      />
      {style.dash === "origin" && <span className="qzk-ds-meta" title="Dash lengths imported from Origin, which grow with the line width; pick a kind to use the app's">Origin's lengths</span>}
      {custom && (
        <>
          <input
            className="qz-input qz-num" style={{ width: 120 }} value={draft} aria-label="Dash lengths" placeholder="6 3 1 3"
            aria-invalid={bad} title={`On and off lengths in points, up to ${MAX_DASH_ENTRIES} numbers, each up to ${MAX_DASH_PT}. An odd list repeats.`}
            onChange={(e) => {
              setDraft(e.target.value);
              const list = parseDashText(e.target.value);
              if (list) setSeriesStyle(channel, { line: "custom", dash: list }, `dash:${channel}`);
            }}
          />
          <span className="qzk-ds-meta">pt{bad ? ": enter 1 to 8 positive lengths, up to 50" : ""}</span>
        </>
      )}
    </div>
  );
}
