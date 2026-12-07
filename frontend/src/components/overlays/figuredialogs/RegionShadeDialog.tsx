// Format a shaded region (plan item 56, P76): its colour and its opacity, which was one fixed number (25 %) before. Opened from
// "Format…" in the Region shades card. Same shell as the other object popups.
import { useRef, useState } from "react";

import { readShadeOpacity } from "../../../lib/objectLookRead";
import { REGION_SHADE_ALPHA } from "../../../lib/uplotOverlays";
import { useApplySession } from "../../../lib/useApplySession";
import { formatRegionShade } from "../../../store/objectFormat";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";
import ColorField from "./ColorField";

export default function RegionShadeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const shade = useApp((s) => s.regionShades.find((r) => r.id === id));
  const [fill, setFill] = useState<string | undefined>(shade?.fill);
  const [opacity, setOpacity] = useState(String(Math.round((readShadeOpacity(shade?.opacity) ?? REGION_SHADE_ALPHA) * 100)));
  const touched = useRef(new Set<"fill" | "opacity">());
  const inSession = useApplySession("format region shade");
  if (!shade) return <div className="qzk-ds-meta">This shaded region no longer exists.</div>;
  const apply = () => {
    inSession(() => formatRegionShade(id, (cur) => {
      const out: { fill?: string; opacity?: number } = {};
      if (touched.current.has("fill") && fill) out.fill = fill.startsWith("#") && fill.length === 7 ? fill : cur.fill;
      const pct = Number(opacity);
      if (touched.current.has("opacity") && opacity.trim() !== "" && Number.isFinite(pct) && pct >= 0 && pct <= 100) out.opacity = pct / 100;
      return out;
    }));
    touched.current.clear();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 360 }}>
      <ColorField label="Fill colour" value={fill} onChange={(c) => { touched.current.add("fill"); setFill(c ?? shade.fill); }} autoLabel="Keep" />
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="shade-op">Opacity (%)</label>
        <input id="shade-op" type="text" className="qz-input" style={{ width: 64 }} value={opacity} onChange={(e) => { touched.current.add("opacity"); setOpacity(e.target.value); }} />
        <span className="qzk-helptext">The default is 25.</span>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
