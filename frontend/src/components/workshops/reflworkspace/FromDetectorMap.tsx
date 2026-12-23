// Reflectometry workspace, Data tab: make a data set from a detector map in the Library (the "Detector map to reflectivity"
// window). Shown only when there is such a map.

import { isLowAngleMap } from "../../../lib/reflmap/isLowAngleMap";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { Button, Select } from "../../primitives";

const WHAT = "Make a reflectivity curve from a low-angle detector map.";

export default function FromDetectorMap({ datasets }: { datasets: Dataset[] }) {
  const open = useApp((s) => s.setReflMapFor);
  const maps = datasets.filter(isLowAngleMap);
  if (!maps.length) return null;
  return (
    <div className="qzk-wsd-add">
      {maps.length === 1 ? (
        <Button size="sm" title={WHAT} onClick={() => open(maps[0].id)}>Detector map to reflectivity…</Button>
      ) : (
        <Select aria-label="Detector map to reflectivity" title={WHAT} value="" onChange={(e) => e.target.value && open(e.target.value)}
          options={[{ value: "", label: "Detector map to reflectivity…" }, ...maps.map((m) => ({ value: m.id, label: m.name }))]} />
      )}
    </div>
  );
}
