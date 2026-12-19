// Peaks workshop - the powder-XRD notes under the detected-peaks table: which X-ray source the search used
// (the file's own, or an ASSUMED anode the user can change), the "Fit Kα1/Kα2 doublets" option, the powder-search
// switch for data not typed as powder, and the candidates the search removed, each with its reason. Nothing is
// dropped silently: a hump taken for background, a Kα2 copy, a Kβ / W Lα / λ/2 satellite and a strong
// candidate a filter removed are all listed here.

import { useEffect, useState } from "react";

import { fmtNum } from "../../../lib/format";
import { getXraySources, type RejectedPeak, type XraySource, type XrdSourceInfo } from "../../../lib/api/peaks";
import { kaLinesFromMetadata, wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import { Checkbox } from "../../primitives/Checkbox";
import { scanKind, xrdSearchDefault } from "./peakSource";

/** Up to this many removed candidates are listed one per line. */
const MAX_LISTED = 8;

interface Props {
  metadata: Record<string, unknown> | undefined;
  rejected: readonly RejectedPeak[];
  /** What the XRD search reported about its source (null for the plain /find). */
  info?: XrdSourceInfo | null;
  /** The dataset id the per-dataset powder-search switch belongs to. */
  datasetId?: string;
}

let sourcesPromise: ReturnType<typeof getXraySources> | null = null;

/** The anode table, fetched once (the calc table is the only copy). */
function useAnodes(wanted: boolean): XraySource[] {
  const [list, setList] = useState<XraySource[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    sourcesPromise ??= Promise.resolve().then(() => getXraySources());
    sourcesPromise.then((r) => live && setList(r.anodes)).catch(() => { sourcesPromise = null; });
    return () => { live = false; };
  }, [wanted]);
  return list;
}

export default function PeakXrdNotes({ metadata, rejected, info = null, datasetId }: Props) {
  const lines = kaLinesFromMetadata(metadata);
  const on = usePeakKa2Pref((s) => s.on);
  const setOn = usePeakKa2Pref((s) => s.setOn);
  const anode = usePeakKa2Pref((s) => s.anode);
  const setAnode = usePeakKa2Pref((s) => s.setAnode);
  const search = usePeakXrdSearch((s) => (datasetId ? s.byId[datasetId] : undefined));
  const setSearch = usePeakXrdSearch((s) => s.set);
  const kind = scanKind(metadata);
  const canSwitch = kind === "other" && datasetId !== undefined;
  const searching = search ?? xrdSearchDefault(metadata);
  // nothing declared in the file: the source is ASSUMED (Cu unless the user picks another or none)
  const showSource = searching && kind !== "rocking" && lines === null && wavelengthFromMetadata(metadata) === null;
  const doubletOffered = searching && kind !== "rocking" && (lines !== null || (showSource && anode !== "off"));
  const anodes = useAnodes(showSource);
  if (!doubletOffered && !showSource && !canSwitch && rejected.length === 0) return null;
  const shown = rejected.slice(0, MAX_LISTED);
  const noKa2 = info?.ka2?.present === false;
  return (
    <div style={{ marginTop: 6 }}>
      {canSwitch && (
        <div title="Run the powder-XRD search (hump, Kα2 and satellite screens) on this data; it is on when the X axis is named 2θ.">
          <Checkbox checked={searching} onChange={(v) => datasetId && setSearch(datasetId, v)}>
            <span className="qzk-ds-meta">XRD powder search</span>
          </Checkbox>
        </div>
      )}
      {showSource && (
        <div className="qzk-ds-meta" title="The file declares no wavelength, so the Kα lines, satellites and d-spacings assume this anode.">
          {anode === "off" ? "Source: none assumed " : `Source: assumed ${info?.source.anode ?? anode} Kα `}
          <select
            className="qz-select"
            aria-label="Assumed X-ray anode"
            value={anode}
            onChange={(e) => setAnode(e.target.value)}
            title="The anode whose Kα1, Kα2 and Kβ lines are assumed for this file."
          >
            {(anodes.length ? anodes.map((a) => a.name) : [anode === "off" ? "Cu" : anode]).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
            <option value="off">none</option>
          </select>
        </div>
      )}
      {doubletOffered && (
        <div title="Find and fit each peak as a Kα1 plus Kα2 pair; Kα2 positions follow Bragg's law from the source wavelengths.">
          <Checkbox checked={on} onChange={setOn}>
            <span className="qzk-ds-meta">Fit Kα1/Kα2 doublets</span>
          </Checkbox>
        </div>
      )}
      {noKa2 && on && (
        <div className="qzk-ds-meta" role="status" data-peak-no-ka2>
          No Kα2 in this pattern, fitted single peaks.
        </div>
      )}
      {rejected.length > 0 && (
        <div className="qzk-ds-meta" role="status" data-peak-rejected>
          <div>{`Not listed (${rejected.length}):`}</div>
          {shown.map((r) => (
            <div key={`${r.kind}-${r.center}`}>{`${fmtNum(r.center)} - ${r.reason}.`}</div>
          ))}
          {rejected.length > shown.length && <div>{`and ${rejected.length - shown.length} more.`}</div>}
        </div>
      )}
    </div>
  );
}
