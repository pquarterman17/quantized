// Model pane: the layer block. A slim to-scale drawing of the stack on the left and the layer table beside it, one
// row per layer (ambient first, substrate last); the S1 value columns, then one group of columns per further sample
// (they scroll sideways, the name column stays). A sample cell is blank while it matches S1. The absorption column
// shows only while some value uses it. Stateless apart from which graded rows are open, the hand-picked columns and
// the measured geometry that lines the drawing up with the rows.

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { Button } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import AddLayerControl from "./AddLayerControl";
import BoundsEditor from "./BoundsEditor";
import LayerRow, { type RowEdits } from "./LayerRow";
import StackPicture from "./StackPicture";
import { absorptionInUse, inlineNeed, NAME_COL_MAX, NAME_COL_W, ROW_H, shownColumns } from "./layerLook";
import { FIELD_FULL, FIELD_HEAD, FIELD_LABEL, FIELD_UNIT, visibleFields, type RowBadges } from "./modelPaneView";
import { showsAngle } from "./reflWsAngle";
import type { SampleId, WsModel } from "./reflWsTypes";

interface Geometry {
  top: number;
  height: number;
  width: number;
}

export default function LayerTable({
  model,
  polarized,
  selectedLayerId,
  badges,
  edits,
  onBounds,
  allowGraded = true,
  label = "Layers",
  tied,
}: {
  model: WsModel;
  polarized: boolean;
  selectedLayerId: string | null;
  badges: RowBadges;
  edits: RowEdits;
  allowGraded?: boolean;
  label?: string;
  /** Cells a constraint sets (`tiedKey`), with the expression. */
  tied?: ReadonlyMap<string, string>;
  onBounds: (id: string, field: Parameters<RowEdits["vary"]>[1], sample: SampleId, bound: "min" | "max", v: number | null) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [byHand, setByHand] = useState(false);
  const [menu, setMenu] = useState(false);
  const inUse = absorptionInUse(model.layers, model.constraints);
  const fields = shownColumns(visibleFields(polarized, showsAngle(model)), inUse || byHand);
  const extra = model.samples.map((s) => s.id).filter((id) => id !== "S1");
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const selected = model.layers.find((l) => l.id === selectedLayerId) ?? null;
  const first = label === "Layers";

  // The drawing is as tall as the layer rows and starts at the first one; the dots go under their numbers when the
  // pane cannot hold them beside (below).
  const block = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geometry>({ top: 0, height: model.layers.length * ROW_H, width: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const rows = Array.from(wrap.current?.querySelectorAll<HTMLElement>("tbody tr[data-layer-id]") ?? []);
      const box = block.current?.getBoundingClientRect();
      const height = rows.reduce((a, r) => a + r.getBoundingClientRect().height, 0);
      const next: Geometry = {
        top: rows.length && box ? Math.round(rows[0].getBoundingClientRect().top - box.top) : 0,
        height: Math.round(height) || model.layers.length * ROW_H,
        width: wrap.current?.clientWidth ?? 0,
      };
      setGeo((g) => (g.top === next.top && g.height === next.height && g.width === next.width ? g : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !wrap.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(wrap.current);
    const table = wrap.current.querySelector("table");
    if (table) ro.observe(table);
    return () => ro.disconnect();
  });
  const stacked = geo.width > 0 && inlineNeed(fields.length) > geo.width;
  const nameW = geo.width > 0 && !stacked ? Math.min(NAME_COL_MAX, NAME_COL_W + Math.max(0, geo.width - inlineNeed(fields.length))) : NAME_COL_W;

  return (
    <>
      <div className="qzk-ws-block" ref={block}>
        <div className="qzk-ws-drawing" style={{ paddingTop: geo.top }}>
          <StackPicture
            layers={model.layers}
            selectedId={selectedLayerId}
            onSelect={edits.select}
            onMove={edits.move}
            height={geo.height}
            label={first ? "Layer stack" : "Second layer stack"}
          />
        </div>
        {/* A narrow free gutter: a repeat group's bracket and count will sit here later. */}
        <div className="qzk-ws-gutter" aria-hidden="true" />
        <div className="qzk-ws-tablewrap" ref={wrap}>
          <table className="qzk-ws-table" aria-label={label} data-dots={stacked ? "stacked" : "beside"} style={{ "--qzk-name-w": `${nameW}px` } as CSSProperties}>
            <thead>
              {extra.length > 0 && (
                <tr>
                  <th />
                  <th colSpan={fields.length} scope="colgroup">S1</th>
                  {extra.map((s) => (
                    <th key={s} colSpan={fields.length} scope="colgroup" className="qzk-ws-sample">
                      {model.samples.find((x) => x.id === s)?.label ?? s}
                    </th>
                  ))}
                  <th />
                </tr>
              )}
              <tr>
                <th scope="col">Layer</th>
                {[...Array(1 + extra.length)].flatMap((_, g) =>
                  fields.map((f) => (
                    <th
                      key={`${g}-${f}`}
                      scope="col"
                      className={`qzk-ws-head-num${g > 0 ? " qzk-ws-sample" : ""}`}
                      aria-label={`${FIELD_LABEL[f]} (${FIELD_UNIT[f]})`}
                      title={`${FIELD_FULL[f]} (${FIELD_UNIT[f]})`}
                    >
                      {FIELD_HEAD[f]}
                    </th>
                  )),
                )}
                <th className="qzk-ws-act" aria-label="Row actions" />
              </tr>
            </thead>
            <tbody>
              {model.layers.map((layer, i) => (
                <LayerRow
                  key={layer.id}
                  layer={layer}
                  index={i}
                  count={model.layers.length}
                  fields={fields}
                  extraSamples={extra}
                  selected={layer.id === selectedLayerId}
                  badges={badges[layer.id] ?? []}
                  open={open.has(layer.id)}
                  onToggleOpen={toggle}
                  edits={edits}
                  allowGraded={allowGraded}
                  tied={tied}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="qzk-ws-foot">
        <AddLayerControl onAddLayer={() => edits.add(selected?.id ?? model.layers[Math.max(0, model.layers.length - 2)].id)} />
        <span className="qzk-ws-key">
          <span className="qzk-ws-key-i"><span className="qzk-ws-dot-mark qzk-ws-free-mark" aria-hidden="true" /> free</span>
          <span className="qzk-ws-key-i"><span className="qzk-ws-dot-mark" aria-hidden="true" /> fixed</span>
          <span className="qzk-ws-key-i"><span className="qzk-ws-tie-mark" aria-hidden="true" /> tied</span>
        </span>
        <Button size="sm" aria-expanded={menu} onClick={() => setMenu(!menu)} title="Choose the columns">
          Columns
        </Button>
      </div>
      {menu && (
        <div className="qzk-ws-colmenu" role="group" aria-label="Columns">
          <Checkbox
            checked={inUse || byHand}
            disabled={inUse}
            onChange={setByHand}
            title={inUse ? "Some value uses absorption, so the column stays" : "Show the absorption (imaginary SLD) of every layer"}
          >
            Absorption (iSLD)
          </Checkbox>
        </div>
      )}
      {selected && <BoundsEditor layer={selected} fields={fields} samples={extra} onBound={onBounds} />}
    </>
  );
}
