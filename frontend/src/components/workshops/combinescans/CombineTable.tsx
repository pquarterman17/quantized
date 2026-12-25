// The scan table of the Combine scans window: one compact row per dataset.
// The dot is the scan's colour in the plot; the scale shows the fitted value in
// grey with its error, or the typed number when "Fit" is off.

import type { CombineCurve } from "../../../lib/api/combineScans";
import { seriesColor } from "../../../lib/seriesStyleCycle";
import type { Dataset } from "../../../lib/types";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { fileTimeText, looksLikeBackground, type Row } from "./combineModel";

const fmt = (v: number, e: number): string => `${v.toPrecision(4)} ± ${e.toPrecision(2)}`;

interface Props {
  rows: Row[];
  datasets: Dataset[];
  curve: CombineCurve | null;
  setRow: (id: string, patch: Partial<Row>) => void;
}

export default function CombineTable({ rows, datasets, curve, setRow }: Props) {
  const scans = rows.filter((r) => r.role === "scan");
  const bgs = rows.filter((r) => r.role === "background");
  return (
    <table className="qzk-combine-rows" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
      <thead>
        <tr style={{ textAlign: "left" }}>
          <th /><th>Dataset</th><th>Use as</th>
          <th title="Count time in seconds, or the monitor count for neutron data">Time or monitor</th>
          <th title="Goes on top of the conversion between percent and R">Scale</th><th>Background</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const d = datasets.find((x) => x.id === r.id);
          const j = scans.findIndex((s) => s.id === r.id);
          const k = j >= 0 && curve ? curve.order.indexOf(j) : -1;
          // A scan the shown curve has no points in still has its scale (one for all cross sections).
          const info = k >= 0 ? curve?.scans[k] : j >= 0 ? curve?.allScans?.find((s) => s.scan === j) : undefined;
          return (
            <tr key={r.id}>
              <td style={{ width: 14 }}>
                {r.role === "scan" && <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 5, background: seriesColor(k >= 0 ? k : Math.max(j, 0)) }} />}
              </td>
              <td style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.name}>
                {r.name}
                {r.role === "scan" && looksLikeBackground(r.name) && (
                  <Button size="sm" style={{ marginLeft: 6 }} onClick={() => setRow(r.id, { role: "background" })}>Use as background</Button>
                )}
              </td>
              <td>
                <Select aria-label={`Use ${r.name} as`} options={[{ value: "scan", label: "Scan" }, { value: "background", label: "Background" }]}
                  value={r.role} onChange={(e) => setRow(r.id, { role: e.target.value as Row["role"] })} />
              </td>
              <td><NumberField aria-label={`Count time of ${r.name}`} value={r.exposure} placeholder={fileTimeText(d) || "enter"} width={64} onChange={(v) => setRow(r.id, { exposure: v })} /></td>
              <td style={{ whiteSpace: "nowrap" }}>
                {r.role === "scan" && (
                  info?.scaleSource === "reference" && r.fit ? (
                    <span aria-label={`Scale of ${r.name}`} style={{ color: "var(--text-faint)" }}>1 (reference)</span>
                  ) : r.fit ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <span aria-label={`Scale of ${r.name}`} style={{ color: "var(--text-faint)", minWidth: 96, display: "inline-block" }}>
                        {info ? (info.scaleSource === "fitted" ? fmt(info.scale, info.scaleErr) : info.scaleSource === "reference" ? "1 (reference)" : "1") : "—"}
                      </span>
                      <Checkbox checked onChange={() => setRow(r.id, { fit: false, scale: info ? String(info.scale) : "1" })} ariaLabel={`Fit the scale of ${r.name}`}>Fit</Checkbox>
                    </span>
                  ) : (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <NumberField aria-label={`Scale of ${r.name}`} value={r.scale} width={80} onChange={(v) => setRow(r.id, { scale: v })} />
                      <Checkbox checked={false} onChange={() => setRow(r.id, { fit: true })} ariaLabel={`Fit the scale of ${r.name}`}>Fit</Checkbox>
                    </span>
                  )
                )}
              </td>
              <td>
                {r.role === "scan" && bgs.length > 0 ? (
                  <Select aria-label={`Background of ${r.name}`} value={r.bg}
                    options={[{ value: "none", label: "none" }, ...(bgs.length > 1 ? [{ value: "all", label: "all, averaged" }] : []), ...bgs.map((b) => ({ value: b.id, label: b.name }))]}
                    onChange={(e) => setRow(r.id, { bg: e.target.value })} />
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
