// The look of one curve's drop lines (wave 53): colour, width, dash and "every n-th point". Shown under "Drop lines" in the curve popup's Marks tab,
// once drop lines are on. Rules `lib/symbolSanitize.ts` (canvas) and `calc/figure_drop_look.py` (export). Untouched = today's thin dotted line.

import { DROP_DASHES, DROP_EVERY_MAX, DROP_WIDTH, type DropDash } from "../../lib/symbolSanitize";
import type { SeriesStyle } from "../../lib/types";
import { NumberField } from "../primitives/NumberField";
import IconSelect from "../primitives/IconSelect";
import { dashOptions } from "../primitives/iconPictures";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  style: SeriesStyle;
  set: (patch: Partial<SeriesStyle>, coalesce?: string) => void;
}

const row = { display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" } as const;
const DASH_NAMES: Record<DropDash, string> = { dotted: "Dotted", solid: "Solid", dashed: "Dashed", dashdot: "Dash-dot" };
const hexOf = (c: string | undefined): string => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#000000");

export default function SeriesDropLookControls({ style, set }: Props) {
  return (
    <div role="group" aria-label="Drop line look" style={row}>
      <input
        type="color" aria-label="Drop line colour" title="Drop line colour (default: the curve's colour)" value={hexOf(style.dropColor)}
        onChange={(e) => set({ dropColor: e.target.value }, "drop-color")} style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border)" }}
      />
      {style.dropColor && (
        <Button type="button" variant="ghost" size="sm" aria-label="Drop line colour: the curve's" title="Back to the curve's colour" onClick={() => set({ dropColor: undefined })}><span className="qzk-auto-chip">Auto</span></Button>
      )}
      <NumberField
        aria-label="Drop line width" presets="line" title={`Width in points, ${DROP_WIDTH.min} to ${DROP_WIDTH.max} (1 when empty)`} unit="pt" width={48} placeholder="1"
        value={style.dropWidth != null ? String(style.dropWidth) : ""}
        onChange={(v) => {
          const n = Number(v);
          if (v.trim() === "") set({ dropWidth: undefined });
          else if (Number.isFinite(n) && n >= DROP_WIDTH.min && n <= DROP_WIDTH.max) set({ dropWidth: n });
        }}
      />
      <IconSelect
        aria-label="Drop line dash" value={style.dropDash ?? "dotted"} options={dashOptions(DROP_DASHES, DASH_NAMES)}
        onChange={(v) => set({ dropDash: v === "dotted" ? undefined : (v as DropDash) })}
      />
      <NumberField
        aria-label="Drop line every" title={`Draw a drop line at the first point and then every n-th (2 to ${DROP_EVERY_MAX}; every point when empty)`} unit="every" width={56} placeholder="1"
        value={style.dropEvery != null ? String(style.dropEvery) : ""}
        onChange={(v) => {
          const n = Number(v);
          if (v.trim() === "" || n === 1) set({ dropEvery: undefined });
          else if (Number.isInteger(n) && n >= 2 && n <= DROP_EVERY_MAX) set({ dropEvery: n });
        }}
      />
    </div>
  );
}
