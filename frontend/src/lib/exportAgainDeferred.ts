// The half of `./exportAgain` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./exportAgain` re-exports it, so importers name that module.

import { last, graphKey, type LastFigureExport, type GraphState } from "./exportAgain";

export const rememberFigureExport = (s: GraphState, record: LastFigureExport): void => void last.set(graphKey(s), record);
