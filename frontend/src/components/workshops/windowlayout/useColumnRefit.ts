// A shorter desk (the browser window shrunk) re-fits the docked columns (lib/windowLayout/columnRefit.ts):
// shares are fractions, so a window that had its minimum height can fall under it by itself. A taller desk
// needs nothing. The desk's own upkeep, like the narrow tile, so it is not an edit of the user's layout template.

import { useEffect, useRef } from "react";

import { refitColumns } from "../../../lib/windowLayout/columnRefit";
import { applyLayout } from "../../../store/windowLayoutActions";

export function useColumnRefit(deskHeight: number | undefined): void {
  const last = useRef<number | undefined>(undefined);
  useEffect(() => {
    const before = last.current;
    last.current = deskHeight;
    if (before === undefined || deskHeight === undefined) return;
    applyLayout((l) => refitColumns(l, before, deskHeight), false);
  }, [deskHeight]);
}
