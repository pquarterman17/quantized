// Reflectometry workspace: magnetic dead layers, the two optional columns of the layer table. Pure.
//
// A film layer of polarised data may declare a dead layer at its surface side (`dead_above`) and at its substrate side
// (`dead_below`), in Å (calc/refl_dead.py). A layer that never declared one has no such field: nothing is sent for it.

import type { DeadField, WsLayer } from "./reflWsModel";

export const DEAD_FIELDS: readonly DeadField[] = ["dead_above", "dead_below"];

export const isDeadField = (f: string): f is DeadField => f === "dead_above" || f === "dead_below";

/** Does this layer (film, not the ambient or the substrate) have any dead layer declared? */
export const declaresDead = (l: WsLayer): boolean => l.dead_above !== undefined || l.dead_below !== undefined;
