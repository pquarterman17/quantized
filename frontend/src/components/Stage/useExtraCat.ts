// The Y3+ axes in play as the payload's category stage reads them (lib/catExtraY.ts), kept the same object while their content is.

import { useMemo } from "react";

import { extraCatSpec, type ExtraCat } from "../../lib/catExtraY";
import type { ExtraYAxis } from "../../lib/multiYModel";
import { useStableByEquality } from "../../lib/useStableByEquality";
import { useApp } from "../../store/useApp";

/** `extraCatSpec` of a view's model, content-stable (a document's view is a fresh object each read). */
export function useExtraCatOf(yAxes: readonly ExtraYAxis[], yAxisOf: Readonly<Record<number, number>>): ExtraCat | null {
  return useStableByEquality(useMemo(() => extraCatSpec(yAxes, yAxisOf), [yAxes, yAxisOf]));
}

/** The focused window's. */
export function useExtraCat(): ExtraCat | null {
  return useExtraCatOf(useApp((s) => s.yAxes), useApp((s) => s.yAxisOf));
}
