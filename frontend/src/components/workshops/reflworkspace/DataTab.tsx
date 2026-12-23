// Reflectometry workspace: the Data tab. The data sets that are fitted, each with its cross sections; what every data set
// shares sits at the foot. Stateless apart from the store it edits through callbacks.

import { Select } from "../../primitives";
import type { Dataset } from "../../../lib/types";
import { rowsLeftOutSuffix } from "../../../lib/rowsLeftOutLine";
import { MAX_CHANNELS, type ChannelBinding, type FitDataSettings } from "../reflectivity/reflFitData";
import RowsLeftOutLines from "../analysisselection/RowsLeftOutLines";
import { spinFlipCurves } from "../reflectivity/reflSpinGuard";
import AddDataSet from "./AddDataSet";
import DataSetCard from "./DataSetCard";
import DataShared from "./DataShared";
import FromDetectorMap from "./FromDetectorMap";
import { dataSetViews } from "./reflWsDataOps";
import { usesInstrument } from "./reflWsSetValues";
import { libraryGroups, type LibraryGroup } from "./reflWsGroups";
import type { Radiation, WsModel } from "./reflWsTypes";

export interface DataEdits {
  patchChannel: (index: number, patch: Partial<ChannelBinding>) => void;
  /** One edit of the model (a switch, a name, a value of a data set). */
  edit: (fn: (m: WsModel) => WsModel) => void;
  /** Bind this library data set (and the files that go with it) as the data to fit. */
  pickDataset: (id: string) => void;
  /** Add the files of a library group as more data sets. */
  addGroup: (g: LibraryGroup) => void;
  settings: (patch: Partial<FitDataSettings>) => void;
  setRadiation: (r: Radiation) => void;
}

export default function DataTab({
  model,
  datasets,
  settings,
  lambda,
  scaleNote = null,
  edits,
}: {
  model: WsModel;
  datasets: Dataset[];
  settings: FitDataSettings;
  /** The wavelength 2θ converts with, or null when unknown. */
  lambda: number | null;
  /** Why the scale is not set from the files, or null. */
  scaleNote?: string | null;
  edits: DataEdits;
}) {
  if (datasets.length === 0) return <div className="qzk-wsd-note" role="note">Import a reflectivity data set to fit the model to it.</div>;
  const views = dataSetViews(model);
  const channels = model.data.filter((d) => !d.off).map((d) => d.channel);
  const bound = new Set(model.data.map((d) => d.channel.datasetId));
  const flips = [...bound].flatMap((id) => {
    const d = datasets.find((x) => x.id === id);
    return d ? spinFlipCurves(d.data.metadata, d.data.labels ?? []) : [];
  });
  return (
    <section className="qzk-wsd" aria-label="Data" data-testid="ws-data-tab">
      {model.data.length === 0 ? (
        <Select aria-label="data set to fit" options={[{ value: "", label: "Choose a data set…" }, ...datasets.map((x) => ({ value: x.id, label: x.name }))]} value="" onChange={(e) => e.target.value && edits.pickDataset(e.target.value)} />
      ) : (
        views.map((v) => (
          <DataSetCard
            key={v.id}
            view={v}
            model={model}
            datasets={datasets}
            settings={settings}
            edit={edits.edit}
            patchChannel={edits.patchChannel}
            onlyOne={views.length === 1}
            others={views.filter((o) => o.id !== v.id)}
            defaultOpen={views.length <= 4 || v.id === "S1"}
          />
        ))
      )}
      {/* The fit reads each data set's analysis view: excluded and filtered-out rows are left out, then the Q window narrows it.
          A data set that is read whole needs no line. */}
      <RowsLeftOutLines ids={datasets.filter((d) => bound.has(d.id) && (d.pending || rowsLeftOutSuffix(d))).map((d) => d.id)} />
      {model.data.length > 0 && <AddDataSet groups={libraryGroups(datasets, bound)} full={model.data.length >= MAX_CHANNELS || views.length >= 8} onPick={edits.addGroup} />}
      {flips.length > 0 && (
        <div className="qzk-wsd-note" role="note">
          Choose +− or −+ for {[...new Set(flips)].join(", ")}: the file does not say which it is
        </div>
      )}
      <FromDetectorMap datasets={datasets} />
      {scaleNote && <div className="qzk-wsd-note" role="note">{scaleNote}</div>}
      <DataShared needsLambda={model.samples.some((x) => usesInstrument(model, x.id))} settings={settings} channels={channels} lambda={lambda} radiation={model.radiation} onRadiation={edits.setRadiation} patch={edits.settings} />
      {settings.xKind === "twotheta" && lambda == null && (
        <div className="qzk-wsd-note qzk-wsd-bad" role="alert">Wavelength unknown: enter λ to convert 2θ to Q.</div>
      )}
    </section>
  );
}
