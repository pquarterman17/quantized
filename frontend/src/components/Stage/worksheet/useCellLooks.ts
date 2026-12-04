// The grid's cell-look lookup (lib/cellLooks.ts): the sidecar read and sanitized once per change of the dataset's
// metadata, and one style object per distinct look (a column of 100,000 cells shares one). Kept out of the pane and
// the grid, which sit at the component ceiling. A sheet without looks yields `undefined`, so the grid does no work.

import { type CSSProperties, useMemo } from "react";

import { type LookMap, looksOf, lookColors, resolveLook } from "../../../lib/cellLooks";

/** The look style of the cell at (`col`, source `row`), or undefined. `fill` is dropped by the caller when a selection
 *  or a conditional format owns the background. */
export type CellLook = (col: number, row: number) => CSSProperties | undefined;

export interface CellLooks {
  map: LookMap;
  of: CellLook | undefined;
}

export function useCellLooks(metadata: Record<string, unknown> | undefined): CellLooks {
  return useMemo(() => {
    const map = looksOf(metadata);
    if (!Object.keys(map).length) return { map, of: undefined };
    const cache = new Map<string, CSSProperties>();
    const of: CellLook = (col, row) => {
      const look = resolveLook(map, row, col);
      if (!look) return undefined;
      const key = JSON.stringify(look);
      let style = cache.get(key);
      if (!style) {
        style = {
          ...lookColors(look),
          ...(look.bold ? { fontWeight: 700 } : {}),
          ...(look.italic ? { fontStyle: "italic" } : {}),
          ...(look.align ? { textAlign: look.align } : {}),
        };
        cache.set(key, style);
      }
      return style;
    };
    return { map, of };
  }, [metadata]);
}
