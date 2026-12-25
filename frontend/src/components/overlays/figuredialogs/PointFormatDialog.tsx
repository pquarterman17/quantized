// "Format this point…" (wave 53, Origin's Symbol > Colour by point): the colour, shape and size of ONE data point, chosen by right-click
// on the point. Stored per source row with the row states (`store/pointFormat.ts`), so it follows sorting, row delete and insert, and a
// masked or filtered row; every graph of the dataset that uses row states draws it, and the export carries it (`row_colors`,
// `row_markers`, `row_sizes`). OK / Apply write it as ONE undo step per popup session; "Reset this point" gives the point back to its series.

import { useState } from "react";

import { MARKER_SHAPES } from "../../../lib/markerShapes";
import { useApplySession } from "../../../lib/useApplySession";
import { pointLookOf, applyPointLook } from "../../../store/pointFormat";
import { useApp } from "../../../store/useApp";
import IconSelect from "../../primitives/IconSelect";
import { symbolOptions } from "../../primitives/iconPictures";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { usableRowStyle } from "../../../lib/rowStyle";
import ApplyButtons from "./ApplyButtons";
import DialogSubject from "./DialogSubject";
import { Button } from "../../primitives/ButtonSelect";

interface Props {
  datasetId: string;
  channel: number;
  row: number;
  onClose: () => void;
}

const row = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } as const;
const SHAPES = [{ value: "", label: "As the curve", icon: null }, ...symbolOptions(MARKER_SHAPES)];

export default function PointFormatDialog({ datasetId, channel, row: at, onClose }: Props) {
  const ds = useApp((s) => s.datasets.find((d) => d.id === datasetId));
  const name = useApp((s) => s.seriesLabels[channel] ?? ds?.data.labels[channel] ?? `Series ${channel + 1}`);
  const now = pointLookOf(usableRowStyle(ds) ? ds?.rowStyle : undefined, at);
  const [color, setColor] = useState<string | null>(now.color ?? null);
  const [marker, setMarker] = useState<string>(now.marker ?? "");
  const [size, setSize] = useState<string>(now.size !== undefined ? String(now.size) : "");
  const inSession = useApplySession("format point");
  const sizeNum = size.trim() === "" ? null : Number(size);
  const sizeOk = sizeNum === null || (Number.isFinite(sizeNum) && sizeNum >= 0.5 && sizeNum <= 40);
  const apply = () => {
    if (!sizeOk) return false;
    inSession(() => applyPointLook(datasetId, channel, at, { color, marker: marker || null, size: sizeNum }));
    return true;
  };
  const reset = () => {
    inSession(() => applyPointLook(datasetId, channel, at, { color: null, marker: null, size: null }));
    setColor(null); setMarker(""); setSize("");
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 340 }}>
      <DialogSubject kind="Point" name={`${name}, row ${at + 1}`} />
      <div style={row}>
        <Checkbox checked={color !== null} onChange={(on) => setColor(on ? (color ?? "#d62728") : null)}>Own color</Checkbox>
        <input type="color" aria-label="Point color" disabled={color === null} value={color ?? "#d62728"} onChange={(e) => setColor(e.target.value)} />
      </div>
      <div style={row}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Shape</span>
        <IconSelect aria-label="Point shape" options={SHAPES} value={marker} onChange={setMarker} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Size</span>
        <NumberField aria-label="Point size" presets="symbol" unit="pt" width={52} placeholder="as the curve" value={size} onChange={setSize} />
      </div>
      {!sizeOk && <div className="qzk-helptext" role="alert">A size is 0.5 to 40 points.</div>}
      <div className="qzk-helptext">Kept with the row, so it follows sorting and deleted rows. The curve draws it through "Use row states", which this turns on.</div>
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between" }}>
        <Button type="button" variant="ghost" onClick={reset}>Reset this point</Button>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={() => { apply(); }} onCancel={onClose} disabledReason={!sizeOk && "A size is 0.5 to 40 points."} />
      </div>
    </div>
  );
}
