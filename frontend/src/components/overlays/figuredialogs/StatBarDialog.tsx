// One series of the Stat Stage's bar chart (wave 50, `bar-looks`): its colour, fill, pattern and border, from a double-click on one of
// its bars. The popup is the only editor of a plot object (OG23). The look is saved by the series' NAME on the bar mode's marks
// (`PlotView.statMarks.bar.seriesLooks`, `lib/statSeriesLooks`), so a reorder or a hidden column keeps it on its own series; the
// canvas is `Stage/statBarPaint.ts` and the export `calc/figure_bar_look.py`. Apply keeps the popup open, OK applies and closes,
// one undo step per session (`useApplySession`). The box, violin and histogram looks of a later lane extend this dialog.

import { useState } from "react";

import { resolveToHex } from "../../../lib/color";
import { seriesColor } from "../../../lib/seriesStyleCycle";
import type { SeriesStyle } from "../../../lib/seriesStyleTypes";
import { normalizeSeriesLooks, type SeriesLook, type SeriesLooks } from "../../../lib/statSeriesLooks";
import { useApplySession } from "../../../lib/useApplySession";
import { setStatMarks } from "../../../store/statLevelOptions";
import { useApp } from "../../../store/useApp";
import SeriesBarLookControls from "../../Inspector/SeriesBarLookControls";
import SeriesBarValueControls from "../../Inspector/SeriesBarValueControls";
import ApplyButtons from "./ApplyButtons";
import DialogSubject from "./DialogSubject";
import { Button } from "../../primitives/ButtonSelect";

/** `look` with `patch` laid over it; a key set to undefined is removed. */
function merged(look: SeriesLook, patch: Partial<SeriesStyle>): SeriesLook {
  const out: Record<string, unknown> = { ...look, ...patch };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as SeriesLook;
}

export default function StatBarDialog({ series, onClose }: { series: string; onClose: () => void }) {
  const stored = useApp((s) => s.statMarks.bar?.seriesLooks);
  const yKeys = useApp((s) => s.yKeys);
  const ds = useApp((s) => s.datasets.find((d) => d.id === s.activeId));
  const labels = (yKeys ?? []).map((k) => ds?.data.labels[k] ?? "");
  const all: SeriesLooks = normalizeSeriesLooks(stored) ?? {};
  const [draft, setDraft] = useState<SeriesLook>(all[series] ?? {});
  const inSession = useApplySession("bar look");
  const position = Math.max(0, labels.indexOf(series)); // the palette slot the bar is drawn in when it has no colour of its own
  const drawn = resolveToHex(seriesColor(position, draft.color ? { color: draft.color } : undefined)) ?? "#8b5cf6";
  const hex = /^#[0-9a-fA-F]{6}$/;

  const apply = (): boolean => {
    const next: SeriesLooks = { ...all };
    if (Object.keys(draft).length) next[series] = draft;
    else delete next[series];
    inSession(() => setStatMarks("bar", { seriesLooks: Object.keys(next).length ? next : undefined }, "change bar look"));
    return true;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 360 }}>
      <DialogSubject kind="Series" name={series} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Series colour</span>
        <input
          type="color" aria-label="Series colour" title="Series colour (default: the palette's)" value={hex.test(draft.color ?? "") ? draft.color : drawn}
          onChange={(e) => setDraft((d) => merged(d, { color: e.target.value }))} style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border)" }}
        />
        {draft.color && <Button type="button" variant="ghost" size="sm" aria-label="Series colour: palette" onClick={() => setDraft((d) => merged(d, { color: undefined }))}><span className="qzk-auto-chip">Auto</span></Button>}
      </div>
      <SeriesBarLookControls channel={position} style={{ ...draft, bars: true }} drawnColor={drawn} statBar setSeriesStyle={(_c, patch) => setDraft((d) => merged(d, patch))} />
      <SeriesBarValueControls channel={position} style={{ ...draft, bars: true }} styles={{}} statBar setSeriesStyle={(_c, patch) => setDraft((d) => merged(d, patch))} />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
