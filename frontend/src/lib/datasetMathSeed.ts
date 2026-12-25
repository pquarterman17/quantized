// The two datasets the Library's bulk "Dataset math…" row hands the panel (its
// own default pair otherwise stands). Lazy: only that row and the panel import it.

import { create } from "zustand";

export const useDatasetMathSeed = create<{ pair: readonly [string, string] | null }>(() => ({ pair: null }));
