// Model pane: one row of the layer table (and, when open, the graded editor
// under it). Stateless: every edit goes back through the callbacks.

import { Fragment, useState, type CSSProperties } from "react";

import { IconButton } from "../../primitives/IconButton";
import { lazyRegion } from "../../../lib/lazyRegion";
import KnotRows, { type KnotEdits } from "./KnotRows";
import ParamCell from "./ParamCell";
import LayerSliders, { type SliderSource } from "./LayerSliders";
import LayerCheckPanel from "./LayerCheckPanel";
import { groupOf } from "../../../lib/reflWsRepeat";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { applyRemoval } from "./reflWsCheckApply";
import ValueCell from "./ValueCell";
import type { RowSharing } from "./rowSharing";
import { effectiveLimits, outside as outsideLimits } from "./reflWsLimits";
import { layerColorVar, layerKind, tiedKey } from "./layerLook";
import { BADGE_LABEL, FIELD_LABEL, fieldApplies, roleLabel, type RowBadge } from "./modelPaneView";
import type { LayerField, SampleId, WsGradedProfile, WsLayer } from "./reflWsTypes";
import Icon from "../../primitives/Icon";
import { ARROW_DOWN, ARROW_UP, CHEVRON_DOWN, MINUS, PLUS } from "../../../lib/glyphPaths";
import { CHEVRON_UP } from "../../../lib/glyphPathsPanels";

const GradedLayerEditor = lazyRegion(() => import("../reflectivity/GradedLayerEditor"), "Graded layer");

/** What a data set's colour on a number means (hover). */
function scopeText(structure: string, name: string | undefined): string {
  const who = name ?? "this data set";
  return structure === "groups" ? `${who}'s group has its own value here.` : `${who} has its own value here.`;
}

const MARK_GLYPH: Record<RowBadge["kind"], string> = { rhat: "R", bound: "|", undetermined: "?", derived: "=", stale: "!" };

export interface RowEdits {
  select: (id: string) => void;
  /** Shift-click: extend the selection to this row. */
  extend?: (id: string) => void;
  /** Shift plus an arrow key in a name: extend the selection one row up (-1) or down (1). */
  extendBy?: (id: string, dir: -1 | 1) => void;
  rename: (id: string, name: string) => void;
  value: (id: string, field: LayerField, value: number, sample: SampleId) => void;
  vary: (id: string, field: LayerField, vary: boolean, sample: SampleId) => void;
  clear: (id: string, field: LayerField, sample: SampleId) => void;
  move: (id: string, toIndex: number) => void;
  add: (afterId: string) => void;
  remove: (id: string) => void;
  graded: (id: string, graded: WsGradedProfile | undefined) => void;
  /** Fit controls of a graded layer's knots (absent: none are offered). */
  knots?: KnotEdits;
  /** The limits of a value of the first data set, for the plain rows of the second stack (the sharing rows have the value menu's). */
  limits?: (id: string, field: LayerField, p: { min?: number | null; max?: number | null }) => void;
}

export default function LayerRow({
  layer,
  index,
  count,
  fields,
  sharing,
  selected,
  primary = false,
  badges,
  open,
  onToggleOpen,
  edits,
  allowGraded = true,
  locked = false,
  tied,
}: {
  layer: WsLayer;
  index: number;
  count: number;
  fields: LayerField[];
  /** How values are shared between data sets; absent (the second stack): plain cells. */
  sharing?: RowSharing;
  selected: boolean;
  /** The one selected layer (not a layer inside a selected span): its row opens into slider lines. */
  primary?: boolean;
  badges: ReadonlyArray<RowBadge>;
  open: boolean;
  onToggleOpen: (id: string) => void;
  edits: RowEdits;
  /** The second stack of a mixture takes flat layers only. */
  allowGraded?: boolean;
  /** The row is derived from another stack: its name is read-only and it has no row actions. */
  locked?: boolean;
  /** Cells a constraint sets (`tiedKey`), with the expression. */
  tied?: ReadonlyMap<string, string>;
}) {
  const end = index === 0 || index === count - 1;
  const graded = end || !allowGraded ? undefined : layer.graded;
  const span = 2 + fields.length;
  const kind = layerKind(index, count);
  const color = layerColorVar(layer, index, count);
  const toggleGraded = () => {
    if (graded) {
      onToggleOpen(layer.id);
      return;
    }
    edits.graded(layer.id, { knots: [layer.sld.value, layer.sld.value], method: "pchip" });
    if (!open) onToggleOpen(layer.id);
  };

  const [fixedOpen, setFixedOpen] = useState(false);
  const inBlock = useReflWorkspace((st) => groupOf(st.model?.repeats, layer.id) !== undefined);
  const sliders = (() => {
    if (!primary || locked) return null;
        const lines = fields.filter((f) => fieldApplies(f, index, count) && !(graded !== undefined && (f === "sld" || f === "isld")) && !((f === "dead_above" || f === "dead_below") && layer[f] === undefined && !Object.values(layer.perSample).some((c) => c?.[f] !== undefined)));
        const CONSTRAINT = "A constraint you wrote sets this value, so it cannot be moved.";
        const source: SliderSource = sharing
          ? {
              unit: sharing.unit,
              shown: sharing.shown,
              param: (f) => sharing.param(layer.id, f),
              sharing: (f) => sharing.read(layer.id, f),
              sets: sharing.onSets,
              share: (f, c) => sharing.share(layer.id, f, c),
              unset: (f) => sharing.unset?.(layer.id, f),
              lock: (f) => (tied?.get(tiedKey(layer.id, sharing.shown, f)) !== undefined ? CONSTRAINT : (sharing.lock?.(layer.id, f) ?? null)),
              fit: (f) => sharing.fits.get(sharing.cell(layer.id, f) ?? ""),
              write: (f, v) => sharing.value(layer.id, f, v),
              setLimits: (f, p) => sharing.limits(layer.id, f, p),
            }
          : {
              unit: "sld",
              shown: "S1",
              param: (f) => layer[f] ?? null,
              lock: (f) => (tied?.get(tiedKey(layer.id, "S1", f)) !== undefined ? CONSTRAINT : null),
              fit: () => undefined,
              write: (f, v) => edits.value(layer.id, f, v, "S1"),
              setLimits: (f, p) => edits.limits?.(layer.id, f, p),
            };
    if (lines.length === 0) return null;
    return { lines, source };
  })();
  const hasFixed = sliders !== null && sliders.lines.some((f) => !sliders.source.param(f)?.vary);
  return (
    <Fragment>
      <tr aria-selected={selected} data-layer-id={layer.id} onMouseDownCapture={(e) => {
          // Shift plus a click anywhere in the row extends the selection (and keeps the cursor out of the cell).
          if (e.shiftKey && edits.extend) {
            e.preventDefault();
            edits.extend(layer.id);
          }
        }}
        onClick={(e) => !e.shiftKey && edits.select(layer.id)}>
        <th scope="row" className="qzk-ws-name">
          <span className="qzk-ws-namebox">
            <span className={`qzk-ws-sw qzk-ws-k-${kind}`} style={color ? ({ "--qzk-layer": color } as CSSProperties) : undefined} aria-hidden="true" />
            <input
              className="qz-input qzk-ws-name-input"
              aria-label={`Name of ${layer.name}`}
              title={`${roleLabel(index, count)}: ${layer.name}`}
              value={layer.name}
              readOnly={locked}
              onChange={(e) => edits.rename(layer.id, e.target.value)}
              onFocus={() => edits.select(layer.id)}
              onKeyDown={(e) => {
                if (e.shiftKey && edits.extendBy && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                  e.preventDefault();
                  edits.extendBy(layer.id, e.key === "ArrowUp" ? -1 : 1);
                }
              }}
            />
            {badges.length > 0 && (
              <span className="qzk-ws-marks">
                {badges.map((b, i) => {
                  const text = `${BADGE_LABEL[b.kind]}${b.field ? ` · ${FIELD_LABEL[b.field]}` : ""}`;
                  return (
                    <span key={i} className={`qzk-ws-mark qzk-ws-mark-${b.kind}`} title={text} data-tip={text}>
                      <span aria-hidden="true">{MARK_GLYPH[b.kind]}</span>
                      <span className="qz-sr-only">{text}</span>
                    </span>
                  );
                })}
              </span>
            )}
            {hasFixed && (
              <button type="button" className="qzk-ws-chev" aria-expanded={fixedOpen} aria-label={`Sliders for the fixed values of ${layer.name}`} data-tip="Fixed values" data-tip-desc="Show sliders for the values the fit leaves alone." onClick={(e) => { e.stopPropagation(); setFixedOpen((o) => !o); }}>
                {fixedOpen ? <Icon d={CHEVRON_UP} /> : <Icon d={CHEVRON_DOWN} />}
              </button>
            )}
          </span>
        </th>
        {fields.map((f) => {
          const off = !fieldApplies(f, index, count) || (graded !== undefined && (f === "sld" || f === "isld"));
          const info = sharing && !off && !locked ? sharing.read(layer.id, f) : null;
          const value = sharing && info ? sharing.param(layer.id, f) : null;
          return (
            <td key={f}>
              {sharing && info && value ? (
                <ValueCell
                  field={f}
                  label={`${layer.name} ${FIELD_LABEL[f]}`}
                  param={value}
                  fitted={info.free}
                  mixed={info.free && !info.allFree}
                  unset={(f === "dead_above" || f === "dead_below") && layer[f] === undefined && !Object.values(layer.perSample).some((c) => c?.[f] !== undefined)}
                  fit={sharing.fits.get(sharing.cell(layer.id, f) ?? "")}
                  unit={sharing.unit}
                  outside={(value.min !== null || value.max !== null) && outsideLimits(effectiveLimits(f, value), value.value)}
                  tied={tied?.get(tiedKey(layer.id, sharing.shown, f)) ?? tied?.get(tiedKey(layer.id, info.leaders[sharing.shown] ?? "S1", f))}
                  onValue={(v) => sharing.value(layer.id, f, v)}
                  colour={info.sets.length > 1 && info.structure !== "shared" ? sharing.sets.find((x) => x.id === sharing.shown)?.colour : undefined}
                  scopeTip={info.sets.length > 1 ? scopeText(info.structure, sharing.sets.find((x) => x.id === sharing.shown)?.name) : undefined}
                  onFit={() => sharing.setFree(layer.id, f, !info.free)}
                />
              ) : (
                <ParamCell
                  field={f}
                  label={`${layer.name} ${FIELD_LABEL[f]}`}
                  param={layer[f]}
                  disabled={off}
                  tied={tied?.get(tiedKey(layer.id, "S1", f))}
                  tiedByDomain={locked}
                  onValue={(v) => edits.value(layer.id, f, v, "S1")}
                  onVary={(v) => edits.vary(layer.id, f, v, "S1")}
                />
              )}
            </td>
          );
        })}
        <td className="qzk-ws-act">
          {!locked && <span className="qzk-ws-actions">
          {!end && (
            <>
              <span className="qzk-ws-move">
                <IconButton
                  label={`Move ${layer.name} up`}
                  description="Move up"
                  disabled={index <= 1}
                  onClick={() => edits.move(layer.id, index - 1)}
                >
                  <Icon d={ARROW_UP} />
                </IconButton>
                <IconButton
                  label={`Move ${layer.name} down`}
                  description="Move down"
                  disabled={index >= count - 2}
                  onClick={() => edits.move(layer.id, index + 1)}
                >
                  <Icon d={ARROW_DOWN} />
                </IconButton>
              </span>
              {allowGraded && <IconButton
                className="qzk-ws-a-graded"
                label={`${graded ? "Graded profile of" : "Make graded:"} ${layer.name}`}
                description={graded ? "Show the graded profile" : "Make this layer graded"}
                active={graded !== undefined && open}
                onClick={toggleGraded}
              >
                ∿
              </IconButton>}
            </>
          )}
          {index < count - 1 && (
            <IconButton className="qzk-ws-a-add" label={`Add a layer after ${layer.name}`} description="Add a layer below" onClick={() => edits.add(layer.id)}>
              <Icon d={PLUS} />
            </IconButton>
          )}
          {!end && (
            <IconButton className="qzk-ws-a-remove" label={`Remove ${layer.name}`} description="Remove layer" disabled={count <= 2} onClick={() => edits.remove(layer.id)}>
              <Icon d={MINUS} />
            </IconButton>
          )}
          </span>}
        </td>
      </tr>
      {sliders && (
        <tr className="qzk-ws-srow" hidden={!sliders.lines.some((f) => sliders.source.param(f)?.vary) && !fixedOpen}>
          <td colSpan={span}>
            <LayerSliders layer={layer} fields={sliders.lines} source={sliders.source} showFixed={fixedOpen} />
          </td>
        </tr>
      )}
      {primary && !locked && index > 0 && index < count - 1 && (
        <tr className="qzk-ws-srow qzk-ws-crow">
          <td colSpan={span}>
            <LayerCheckPanel part={{ kind: "layer", layer: index }} layerId={layer.id} button="Do I need this layer?" tip={inBlock ? "Refits without this layer in every period of its repeated block and compares the two fits." : undefined} onRemove={(r) => applyRemoval({ kind: "layer", layer: index }, layer.id, r)} />
            {graded !== undefined && <LayerCheckPanel part={{ kind: "gradient", layer: index }} layerId={layer.id} button="Do I need the gradient?" removeWord="Make it sharp" onRemove={(r) => applyRemoval({ kind: "gradient", layer: index }, layer.id, r)} />}
            {(layer.dead_above !== undefined || layer.dead_below !== undefined || Object.values(layer.perSample).some((c) => c?.dead_above !== undefined || c?.dead_below !== undefined)) && <LayerCheckPanel part={{ kind: "dead_layers", layer: index }} layerId={layer.id} button="Do I need the dead layers?" removeWord="Give them up" onRemove={(r) => applyRemoval({ kind: "dead_layers", layer: index }, layer.id, r)} />}
          </td>
        </tr>
      )}
      {graded && open && (
        <tr className="qzk-ws-graded">
          <td colSpan={span}>
            <GradedLayerEditor layer={index} graded={graded} onChange={(g) => edits.graded(layer.id, g)} />
            {edits.knots && <KnotRows layer={layer} edits={edits.knots} />}
            <button type="button" className="qzk-ws-link" onClick={() => edits.graded(layer.id, undefined)}>
              Make this layer a plain slab
            </button>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
