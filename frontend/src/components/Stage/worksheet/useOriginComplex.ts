// An Origin book's complex columns become complex columns when its worksheet opens (and again when a lazy book's data lands):
// lib/complexImport.ts holds the conversion, store/complexOps.ts the quiet write.

import { useEffect } from "react";

import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";

export function useOriginComplex(ds: Dataset | undefined): void {
  const id = ds?.id;
  const waiting = !!ds && ds.pending == null && !!ds.data.metadata?.["origin_complex_imaginary"];
  useEffect(() => {
    if (id && waiting) void runLazy("Loading complex columns…", () => import("../../../store/complexOps")).then((m) => m.convertOriginComplex(id), onLoadFailure);
  }, [id, waiting]);
}
