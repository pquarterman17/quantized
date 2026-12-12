// Origin's complex columns on the way in (W23). An `.opj` import carries the imaginary part of a complex column in
// `metadata.origin_complex_imaginary`, keyed by the column's SHORT name (the real part is the channel); the `.opju` reader
// gives the same pairs (F-998; only a record with no length field stays real-part-only, loss `complex_imaginary_omitted`). Here the pair
// becomes a complex column of this app: the channel is renamed Re(Z), the imaginary part goes in `IMAG_KEY`, and the column
// is typed. A cell with one blank part is missing as a whole: a real number whose partner is blank is kept as a MASKED cell
// (lib/cellMask.ts: the number waits in the sidecar), so nothing is lost silently; an imaginary number whose real part is
// blank cannot wait anywhere and is counted in `droppedImaginary` for the status line.

import { type MaskCell, withMask } from "./cellMask";
import { patchColumnProps } from "./columnProps";
import { IMAG_KEY, realLabel } from "./complexColumn";
import type { Dataset } from "./types";

export interface ComplexImport {
  ds: Dataset;
  /** Complex columns made. */
  columns: number;
  /** Cells whose real part had no imaginary partner: kept as masked cells. */
  maskedReal: number;
  /** Imaginary numbers with a blank real part: not kept. */
  droppedImaginary: number;
}

/** `ds` with the complex columns of an Origin import converted, or null when it has none (or none that map to a channel). */
export function complexFromOrigin(ds: Dataset): ComplexImport | null {
  const meta = ds.data.metadata ?? {};
  const raw = meta["origin_complex_imaginary"];
  const names = meta["origin_column_names"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Array.isArray(names)) return null;
  const rows = ds.data.values.length;
  const side: Record<string, (number | null)[]> = { ...(meta[IMAG_KEY] as Record<string, (number | null)[]> | undefined) };
  const labels = ds.data.labels.slice();
  const hide: MaskCell[] = [];
  const left: Record<string, unknown> = {};
  let props = ds.columnProps;
  let columns = 0;
  let droppedImaginary = 0;
  for (const [short, cells] of Object.entries(raw as Record<string, unknown>)) {
    const col = names.indexOf(short);
    if (col < 0 || col >= labels.length || !Array.isArray(cells) || (props?.[col]?.type !== undefined && props[col].type !== "complex")) {
      left[short] = cells; // no channel for it (or the column has a type already): stays as the importer made it
      continue;
    }
    const im = Array.from({ length: rows }, (_, r) => (typeof cells[r] === "number" && Number.isFinite(cells[r]) ? (cells[r] as number) : null));
    for (let r = 0; r < rows; r++) {
      const re = ds.data.values[r][col];
      if (Number.isFinite(re) && im[r] === null) hide.push({ row: r, col });
      else if (!Number.isFinite(re) && im[r] !== null) {
        im[r] = null;
        droppedImaginary += 1;
      }
    }
    side[col] = im;
    labels[col] = realLabel(labels[col]);
    props = patchColumnProps(props, col, { type: "complex" });
    columns += 1;
  }
  if (columns === 0) return null;
  const { origin_complex_imaginary: _moved, ...rest } = meta;
  const data0 = { ...ds.data, labels, metadata: { ...rest, ...(Object.keys(left).length ? { origin_complex_imaginary: left } : {}), [IMAG_KEY]: side } };
  const masked = hide.length ? withMask(data0, hide, true, labels.length - (ds.formulas?.length ?? 0)) : { data: data0, changed: 0 };
  return { ds: { ...ds, data: masked.data, columnProps: props }, columns, maskedReal: masked.changed, droppedImaginary };
}
