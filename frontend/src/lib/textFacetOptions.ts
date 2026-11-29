// The text columns a facet-by picker can offer beside the real channels (the Figure Builder's "facet by"),
// each with its persisted key (`TEXT_FACET_BASE + sidecar position`, lib/textFacet.ts), the same key Plot >
// Facet by column... saves. Kept out of lib/textFacet.ts, which is eager.

import { textGroupColumns } from "./groupableColumns";
import { TEXT_FACET_BASE } from "./textFacet";
import type { DataStruct } from "./types";

export interface TextFacetOption { label: string; key: number }

/** One option per groupable text column of `data`, in sidecar order. */
export function textFacetOptions(data: DataStruct | null | undefined): TextFacetOption[] {
  return data ? textGroupColumns(data).map((c) => ({ label: c.label, key: TEXT_FACET_BASE + c.entry })) : [];
}
