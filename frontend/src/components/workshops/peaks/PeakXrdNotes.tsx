// Peaks workshop - the powder-XRD notes under the detected-peaks table: the
// "Fit Kα1/Kα2 doublets" option (only for a file that declares both lines) and
// the candidates the search removed, each with its reason. Nothing is dropped
// silently: a hump taken for background and a Kα2 copy are listed here.

import { fmtNum } from "../../../lib/format";
import type { RejectedPeak } from "../../../lib/api/peaks";
import { kaLinesFromMetadata } from "../../../lib/xrdWavelength";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { Checkbox } from "../../primitives/Checkbox";

/** Up to this many removed candidates are listed one per line. */
const MAX_LISTED = 8;

interface Props {
  metadata: Record<string, unknown> | undefined;
  rejected: readonly RejectedPeak[];
}

export default function PeakXrdNotes({ metadata, rejected }: Props) {
  const lines = kaLinesFromMetadata(metadata);
  const on = usePeakKa2Pref((s) => s.on);
  const setOn = usePeakKa2Pref((s) => s.setOn);
  if (!lines && rejected.length === 0) return null;
  const shown = rejected.slice(0, MAX_LISTED);
  return (
    <div style={{ marginTop: 6 }}>
      {lines && (
        <div title="Find and fit each peak as a Kα1 plus Kα2 pair; Kα2 positions follow Bragg's law from the file's wavelengths.">
          <Checkbox checked={on} onChange={setOn}>
            <span className="qzk-ds-meta">Fit Kα1/Kα2 doublets</span>
          </Checkbox>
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
