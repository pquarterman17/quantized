// Reflectometry workspace: one data set in the Data tab. Closed: an arrow, the on/off switch, its name in its own colour. Opened:
// a line per cross section (switch, mark, spin, its own Q range), the scale, and "More" (background, angle offset, sample
// broadening, the file's columns, "This is a different film", removing the data set).

import { Fragment, useMemo, useState } from "react";

import type { Dataset } from "../../../lib/types";
import type { ChannelBinding, FitDataSettings } from "../reflectivity/reflFitData";
import { Switch } from "../../primitives/Switch";
import { IconButton } from "../../primitives/IconButton";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import ColumnsEditor from "./ColumnsEditor";
import CrossSectionRow, { spinText } from "./CrossSectionRow";
import { readSetSharing } from "../../../lib/reflWsSetSharing";
import SetValueLine from "./SetValueLine";
import SetValueRow from "./SetValueRow";
import { isDifferentFilm, moveRow, removeSet, rename, rowOff, rowWindow, setDifferentFilm, setOff, type DataSetView } from "./reflWsDataOps";
import { chipInk } from "./reflWsPlots";
import { setDivergence, shownValue } from "./reflWsSetValues";
import { paletteIndex } from "../../../lib/reflDataSets";
import type { SetField, WsModel } from "./reflWsTypes";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";
import { CHEVRON_UP, PENCIL } from "../../../lib/glyphPathsPanels";

export default function DataSetCard({
  view,
  model,
  datasets,
  settings,
  edit,
  patchChannel,
  onlyOne,
  others,
  defaultOpen = true,
}: {
  view: DataSetView;
  model: WsModel;
  datasets: readonly Dataset[];
  settings: FitDataSettings;
  /** One edit of the model. */
  edit: (fn: (m: WsModel) => WsModel) => void;
  patchChannel: (index: number, patch: Partial<ChannelBinding>) => void;
  /** The only data set: it cannot be removed. */
  onlyOne: boolean;
  /** The other data sets, to move a cross section to. */
  others: DataSetView[];
  /** A few data sets are all open (they fit the tab); many are closed but the first. */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [more, setMore] = useState(false);
  const names = useMemo(() => new Map(datasets.map((d) => [d.id, d.name])), [datasets]);
  // A ticked value has its line under it: limits, a slider, and how it is shared.
  const valueLine = (f: SetField) => readSetSharing(model, f).free && <SetValueLine model={model} field={f} id={view.id} names={names} edit={edit} />;
  const [renaming, setRenaming] = useState(false);
  const colour = paletteIndex(Number(view.id.slice(1)) - 1);
  const name = view.name;
  const nOn = view.rows.filter((r) => !r.data.off).length;
  const broad = shownValue(model, view.id, "sample_broadening");
  return (
    <section className={`qzk-wsd-set${view.on === "none" ? " qzk-wsd-off" : ""}`} aria-label={name} data-testid="ws-data-set" data-on={view.on}>
      <div className="qzk-wsd-sethead">
        <IconButton label={`${open ? "Close" : "Open"} ${name}`} aria-expanded={open} description={open ? "Close" : "Open"} onClick={() => setOpen(!open)}>
          {open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}
        </IconButton>
        <Switch checked={view.on !== "none"} onChange={(v) => edit((m) => setOff(m, view.id, !v))} aria-label={`${name} on`} />
        {renaming ? (
          <input
            className="qz-input qzk-wsd-rename"
            aria-label={`Name of ${name}`}
            defaultValue={name}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              edit((m) => rename(m, view.id, e.currentTarget.value));
              setRenaming(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <button type="button" className="qzk-wsd-name" style={{ color: chipInk(colour) }} title="Rename" onDoubleClick={() => setRenaming(true)} onClick={() => setOpen(!open)}>
            {name}
          </button>
        )}
        <span className="qzk-wsd-sp" />
        {view.on === "some" && <span className="qzk-wsd-dim">{nOn} of {view.rows.length} on</span>}
        <SetValueRow model={model} id={view.id} field="scale" name={name} edit={edit} compact />
        <button type="button" className="qzk-wsd-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? <span>Less <Icon d={CHEVRON_UP} /></span> : <span>More <Icon d={CHEVRON_DOWN} /></span>}
        </button>
        <IconButton label={`Rename ${name}`} description="Rename" onClick={() => setRenaming(true)}>
          <Icon d={PENCIL} />
        </IconButton>
      </div>
      {valueLine("scale")}
      {open && (
        <div className="qzk-wsd-setbody">
          {view.rows.map((r) => {
            const rn = `${name} ${spinText(r.data.channel.spin) || "curve"}`;
            return (
              <CrossSectionRow
                key={r.index}
                row={r.data}
                name={rn}
                colour={colour}
                window={settings}
                onOff={(off) => edit((m) => rowOff(m, r.index, off))}
                onWindow={(w) => edit((m) => rowWindow(m, r.index, w))}
                onSpin={(spin) => patchChannel(r.index, { spin })}
              />
            );
          })}
          {more && (
            <div className="qzk-wsd-morebody">
              {(["background", "theta_offset", "sample_broadening"] as const).map((f) => (
                <Fragment key={f}>
                  <SetValueRow model={model} id={view.id} field={f} name={name} edit={edit} />
                  {valueLine(f)}
                </Fragment>
              ))}
              {(broad.value !== 0 || broad.vary) && (
                <div className="qzk-wsv-row">
                  <span className="qzk-wsv-lbl">Beam divergence (°)</span>
                  <BufferedNumberField
                    className="qzk-ws-num"
                    aria-label={`${name} beam divergence`}
                    value={model.samples.find((s) => s.id === view.id)?.divergence}
                    placeholder="needed"
                    width={84}
                    min={0}
                    title="The angular divergence of the beam (FWHM, degrees), which the sample broadening needs."
                    onValue={(v) => edit((m) => setDivergence(m, view.id, v ?? null))}
                  />
                </div>
              )}
              <div className="qzk-wsd-cslist">
                {view.rows.map((r) => {
                  const rn = `${name} ${spinText(r.data.channel.spin) || "curve"}`;
                  return (
                    <div key={r.index} className="qzk-wsd-colrow">
                      <span className="qzk-wsd-dim">{spinText(r.data.channel.spin) || "curve"}</span>
                      <ColumnsEditor binding={r.data.channel} datasets={datasets} name={rn} patch={(p) => patchChannel(r.index, p)} />
                      <label className="qzk-wsd-line">
                        <span className="qzk-wsd-dim">belongs to</span>
                        <select
                          className="qz-select"
                          aria-label={`${rn} belongs to`}
                          value={view.id}
                          onChange={(e) => edit((m) => moveRow(m, r.index, e.target.value as never))}
                        >
                          <option value={view.id}>{name}</option>
                          {others.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                          <option value="new">a new data set</option>
                        </select>
                      </label>
                    </div>
                  );
                })}
              </div>
              {view.id !== "S1" && (
                <label className="qz-check" title="Gives this data set its own thickness, SLD and roughness, starting from the shared ones.">
                  <input
                    type="checkbox"
                    aria-label={`${name} is a different film`}
                    checked={isDifferentFilm(model, view.id)}
                    onChange={(e) => edit((m) => setDifferentFilm(m, view.id, e.target.checked))}
                  />
                  This is a different film
                </label>
              )}
              <Button type="button" disabled={onlyOne} title={onlyOne ? "The only data set cannot be removed." : "Remove this data set and its cross sections from the fit."} onClick={() => edit((m) => removeSet(m, view.id))}>
                Remove {name}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
