// The half of `./fitOverlayStyle` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./fitOverlayStyle` re-exports it, so importers name that module.



/** The legend text of a Curve Fit curve: names the model ("fit: ExpDec1"). */
export const fitOverlayName = (model: string | undefined): string | undefined => (model ? `fit: ${model}` : undefined);
