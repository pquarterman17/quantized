/** Why the page-level range, scale and step fields are off on an imported page: its cells read their own axes (`PlotView.panelViews`
 *  over the import's), so a page value would be ignored. One sentence, shared by the Axis popup and the Inspector's quick fields. */
export const PAGE_AXES = "This page's panels have their own axes: double-click one to change it.";
