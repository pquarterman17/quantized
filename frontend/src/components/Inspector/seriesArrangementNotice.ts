// What a plot arrangement cannot draw of the per-series marks and connects, and the notice for it (the
// export of that arrangement warns the same). Shared by the data-driven marks card and the Line tab's
// Connect control.

export interface ArrangementNotice {
  text: string;
  /** Only size-by is missing there (the other marks are drawn). */
  sizeOnly: boolean;
}

export const ARRANGEMENT_NOTICES: Record<string, ArrangementNotice> = {
  break: { text: "Not drawn in x-break panels (the export says so too): this series shows as an ordinary line there.", sizeOnly: false },
  facet: { text: "Not drawn in facet grids (the export says so too): this series shows as an ordinary line there.", sizeOnly: false },
  spatial: { text: "Size-by is not drawn in multi-panel cells (the page export says so too): those points keep their normal size.", sizeOnly: true },
};
