// Model pane: the layer block. The layer table, one
// row per layer (ambient first, substrate last); the S1 value columns, then one group of columns per further sample
// (they scroll sideways, the name column stays). A sample cell is blank while it matches S1. The absorption column
// shows only while some value uses it. Stateless apart from which graded rows are open, the hand-picked columns and
// the measured geometry that lines the drawing up with the rows.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { Button, Select } from "../../primitives";
import { useReflWsView } from "../../../store/reflWsView";
import { Checkbox } from "../../primitives/Checkbox";
import AddLayerControl, { type SlabsLoad } from "./AddLayerControl";
import LayerRow, { type RowEdits } from "./LayerRow";
import { DEAD_FIELDS } from "../../../lib/reflWsDead";
import type { DeadField, LayerField } from "../../../lib/reflWsModel";
import { absorptionInUse, deadInUse, inlineNeed, NAME_COL_MAX, NAME_COL_W, ROW_H, shownColumns, type RowBox } from "./layerLook";
import RepeatBar from "./RepeatBar";
import RepeatBrackets from "./RepeatBrackets";
import SuperlatticeForm from "./SuperlatticeForm";
import type { RepeatEdits } from "./repeatEdits";
import { MAG_UNITS, MAG_UNIT_LABEL } from "../../../lib/reflMagUnit";
import { groupOf, orderedGroups } from "../../../lib/reflWsRepeat";
import type { SldPreset } from "../../../lib/types";
import { FIELD_FULL, FIELD_HEAD, FIELD_LABEL, FIELD_UNIT, visibleFields, type RowBadges } from "./modelPaneView";
import { showsAngle } from "./reflWsAngle";
import type { SampleId, WsModel } from "./reflWsTypes";
import type { RowSharing } from "./rowSharing";

interface Geometry {
  top: number;
  height: number;
  width: number;
  rows: RowBox[];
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
  repeat,
  presets,
  locked = false,
  sharing,
  slabs,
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
  /** Repeat groups of this stack (its layers are `model.layers`, its groups `model.repeats`); absent: none are offered. */
  repeat?: RepeatEdits;
  /** The materials the superlattice form offers. */
  presets?: SldPreset[];
  /** The rows are derived from another stack (a magnetic domain): no adding, moving, removing or renaming. */
  locked?: boolean;
  /** How values are shared between the data sets (the first stack); absent: one plain value per cell. */
  sharing?: RowSharing;
  /** The first stack can be read from a refl1d slabs file, from the add menu. */
  slabs?: SlabsLoad;
  onBounds: (id: string, field: Parameters<RowEdits["vary"]>[1], sample: SampleId, bound: "min" | "max", v: number | null) => void;
}) {
  const setMagUnit = useReflWsView((st) => st.setMagUnit);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [byHand, setByHand] = useState(false);
  const [menu, setMenu] = useState(false);
  const [form, setForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // Selected rows: from where the selection began to where it was last extended.
  const [span, setSpan] = useState<{ from: string; to: string } | null>(null);
  const inUse = absorptionInUse(model.layers, model.constraints);
  // The dead layers are columns of the polarised first stack only, off until asked for (or until a layer declares one).
  const [deadByHand, setDeadByHand] = useState<{ dead_above: boolean; dead_below: boolean }>({ dead_above: false, dead_below: false });
  const deadOn = (f: DeadField): boolean => !!sharing && polarized && (deadInUse(model.layers, f) || deadByHand[f]);
  const fields: LayerField[] = [...shownColumns(visibleFields(polarized, showsAngle(model)), inUse || byHand), ...DEAD_FIELDS.filter(deadOn)];
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const selected = model.layers.find((l) => l.id === selectedLayerId) ?? null;
  const first = label === "Layers";
  const stackId = first ? "A" : "B";
  const groups = useMemo(() => orderedGroups(model.layers, model.repeats), [model.layers, model.repeats]);
  const index = (id: string): number => model.layers.findIndex((l) => l.id === id);
  const lo = span ? Math.min(index(span.from), index(span.to)) : -1;
  const hi = span ? Math.max(index(span.from), index(span.to)) : -1;
  const at = selectedLayerId ? index(selectedLayerId) : -1;
  const spanned = span !== null && lo >= 0 && hi >= 0 && at >= lo && at <= hi;
  const range = model.layers.filter((l, i) => (spanned ? i >= lo && i <= hi : l.id === selectedLayerId)).map((l) => l.id);
  const picked = new Set(range.length ? range : selectedLayerId ? [selectedLayerId] : []);
  const selectedGroup = selectedLayerId ? groupOf(model.repeats, selectedLayerId) : undefined;
  const rowEdits: RowEdits = {
    ...edits,
    limits: (id, f, p) => {
      if ("min" in p) onBounds(id, f, "S1", "min", p.min ?? null);
      if ("max" in p) onBounds(id, f, "S1", "max", p.max ?? null);
    },
    select: (id) => {
      setSpan({ from: id, to: id });
      edits.select(id);
    },
    extend: (id) => {
      setSpan({ from: spanned && span ? span.from : (selectedLayerId ?? id), to: id });
      edits.select(id);
    },
    extendBy: (id, dir) => {
      const to = model.layers[Math.max(1, Math.min(model.layers.length - 2, index(span?.to ?? id) + dir))]?.id;
      if (to) rowEdits.extend?.(to);
    },
  };

  // The drawing is as tall as the layer rows and starts at the first one; the dots go under their numbers when the
  // pane cannot hold them beside (below).
  const block = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geometry>({ top: 0, height: model.layers.length * ROW_H, width: 0, rows: [] });
  useLayoutEffect(() => {
    const measure = () => {
      const rows = Array.from(wrap.current?.querySelectorAll<HTMLElement>("tbody tr[data-layer-id]") ?? []);
      const box = block.current?.getBoundingClientRect();
      const height = rows.reduce((a, r) => a + r.getBoundingClientRect().height, 0);
      const next: Geometry = {
        top: rows.length && box ? Math.round(rows[0].getBoundingClientRect().top - box.top) : 0,
        height: Math.round(height) || model.layers.length * ROW_H,
        width: wrap.current?.clientWidth ?? 0,
        rows: box ? rows.map((r) => ({ id: r.dataset.layerId ?? "", top: Math.round(r.getBoundingClientRect().top - box.top), height: Math.round(r.getBoundingClientRect().height) })) : [],
      };
      setGeo((g) => (g.top === next.top && g.height === next.height && g.width === next.width && JSON.stringify(g.rows) === JSON.stringify(next.rows) ? g : next));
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
        {/* The gutter: a bracket and the count of each repeat group. */}
        <div className="qzk-ws-gutter">
          <RepeatBrackets
            groups={groups.map((g) => ({ id: g.group.id, firstId: model.layers[g.span.first].id, lastId: model.layers[g.span.last].id, count: g.group.count }))}
            rows={geo.rows}
            selectedGroupId={selectedGroup?.id}
            onEdit={(gid) => {
              const g = groups.find((x) => x.group.id === gid);
              if (g) rowEdits.select(model.layers[g.span.first].id);
              setFocusTick((t) => t + 1);
            }}
          />
        </div>
        <div className="qzk-ws-tablewrap" ref={wrap}>
          <table className="qzk-ws-table" aria-label={label} data-dots={stacked ? "stacked" : "beside"} style={{ "--qzk-name-w": `${nameW}px` } as CSSProperties}>
            <thead>
              <tr>
                <th scope="col">Layer</th>
                {fields.map((f) => {
                  const unit = f === "msld" && sharing ? MAG_UNIT_LABEL[sharing.unit] : FIELD_UNIT[f];
                  return (
                    <th key={f} scope="col" className="qzk-ws-head-num" aria-label={`${FIELD_LABEL[f]} (${unit})`} title={`${FIELD_FULL[f]} (${unit})`}>
                      {f === "msld" && sharing ? `mSLD (${unit})` : FIELD_HEAD[f]}
                    </th>
                  );
                })}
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
                  sharing={sharing}
                  selected={picked.has(layer.id)}
                  primary={layer.id === selectedLayerId}
                  badges={badges[layer.id] ?? []}
                  open={open.has(layer.id)}
                  onToggleOpen={toggle}
                  edits={rowEdits}
                  allowGraded={allowGraded}
                  locked={locked}
                  tied={tied}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="qzk-ws-foot">
        {!locked && (
          <AddLayerControl
            onAddLayer={() => edits.add(selected?.id ?? model.layers[Math.max(0, model.layers.length - 2)].id)}
            onSuperlattice={repeat && presets ? () => setForm(true) : undefined}
            slabs={slabs}
          />
        )}
        <span className="qzk-ws-key">
          {sharing ? (
            <>
              <span className="qzk-ws-key-i">○ fixed</span>
              <span className="qzk-ws-key-i">● one value</span>
              <span className="qzk-ws-key-i">◆ separate</span>
              <span className="qzk-ws-key-i">◐ groups</span>
            </>
          ) : (
            <>
              <span className="qzk-ws-key-i"><span className="qzk-ws-dot-mark qzk-ws-free-mark" aria-hidden="true" /> free</span>
              <span className="qzk-ws-key-i"><span className="qzk-ws-dot-mark" aria-hidden="true" /> fixed</span>
              <span className="qzk-ws-key-i"><span className="qzk-ws-tie-mark" aria-hidden="true" /> tied</span>
            </>
          )}
        </span>
        {sharing && polarized && (
          <Select
            aria-label="Magnetic unit"
            title="The unit the magnetic SLD is shown in, here and in the plots (stored values do not change)"
            options={MAG_UNITS.map((u) => ({ value: u, label: MAG_UNIT_LABEL[u] }))}
            value={sharing.unit}
            onChange={(e) => setMagUnit(e.target.value as (typeof MAG_UNITS)[number])}
          />
        )}
        <Button size="sm" aria-expanded={menu} onClick={() => setMenu(!menu)} title="Choose the columns">
          Columns
        </Button>
      </div>
      {repeat && <RepeatBar idPrefix={`ws-${stackId}`} layers={model.layers} repeats={model.repeats} group={selectedGroup} range={range} edits={repeat} focusTick={focusTick} />}
      {form && repeat && presets && (
        <SuperlatticeForm
          presets={presets}
          radiation={model.radiation}
          error={formError}
          onCancel={() => setForm(false)}
          onInsert={(period, count) => {
            const err = repeat.insert(selected?.id ?? model.layers[Math.max(0, model.layers.length - 2)].id, period, count);
            setFormError(err);
            if (!err) setForm(false);
          }}
        />
      )}
      {menu && (
        <div className="qzk-ws-colmenu" role="group" aria-label="Columns">
          {sharing && polarized &&
            DEAD_FIELDS.map((f) => (
              <Checkbox
                key={f}
                checked={deadOn(f)}
                disabled={deadInUse(model.layers, f)}
                onChange={(on) => setDeadByHand((d) => ({ ...d, [f]: on }))}
                title={deadInUse(model.layers, f) ? "Some layer has one, so the column stays" : "Show the magnetic dead layer of every magnetic layer, in Å. Nothing is sent for a layer you leave empty."}
              >
                {f === "dead_above" ? "Dead layer above (surface side)" : "Dead layer below (substrate side)"}
              </Checkbox>
            ))}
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
    </>
  );
}
