// The half of `./hostedOwnY` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./hostedOwnY` re-exports it, so importers name that module.



/** `[f, o]` with drawn = `own * f + o` for a series: its curve offset (`aff`) over its hosted map; undefined when it has neither. */
export function readAff(s: { aff?: [number, number]; hosted?: [number, number, string] } | undefined): [number, number] | undefined {
  if (!s?.hosted) return s?.aff;
  const [f, o] = s.hosted;
  return s.aff ? [s.aff[0] * f, s.aff[0] * o + s.aff[1]] : [f, o];
}
