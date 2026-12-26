// The half of `./plotOverlays` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./plotOverlays` re-exports it, so importers name that module.



export const OVERLAY_LEVELS = [0.68, 0.9, 0.95, 0.99] as const;

export const DEFAULT_OVERLAY_LEVEL = 0.95;

export const DEFAULT_SMOOTHER_SPAN = 0.5;
