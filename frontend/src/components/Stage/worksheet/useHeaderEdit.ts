// The header editor's target (HeaderEditor.tsx), extracted from WorksheetPane.tsx under the component ceiling: which column's
// header is being edited and where on screen it sits.

import { useCallback, useState, type RefObject } from "react";

import type { HeaderEditTarget } from "./HeaderEditor";

export function useHeaderEdit(rootRef: RefObject<HTMLElement | null>) {
  const [headerEdit, setHeaderEdit] = useState<HeaderEditTarget | null>(null);
  /** Open the header editor ON column `col`'s header cell. */
  const editHeader = (col: number) => {
    const cells = rootRef.current?.querySelectorAll<HTMLElement>("[data-col]") ?? [];
    const cell = [...cells].find((el) => el.dataset.col === String(col));
    const box = cell?.getBoundingClientRect();
    setHeaderEdit({ col, x: box?.left ?? 80, y: box?.bottom ?? 80 }); // just under the header
  };
  const closeHeaderEdit = useCallback(() => setHeaderEdit(null), []);
  return { headerEdit, editHeader, closeHeaderEdit };
}
