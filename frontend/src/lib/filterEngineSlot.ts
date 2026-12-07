// Where the condition engine (lib/filterEngine.ts) plugs into the eager row reader (lib/datafilter.ts). A module of its own, with no
// imports, so that the engine can register at load whatever order the two are first imported in.

import type { DataFilter, DataStruct } from "./types";

type Engine = (filter: DataFilter, data: DataStruct) => Set<number>;

export const slot: { engine: Engine | null } = { engine: null };
