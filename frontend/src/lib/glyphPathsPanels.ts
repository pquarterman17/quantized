// The second half of `glyphPaths.ts`: marks only lazy-loaded panels, menus and
// windows draw, so their drawings stay out of the startup bundle.

export const ARROW_LEFT = "M13 8H3M7 4L3 8l4 4";
export const ARROW_RIGHT = "M3 8h10M9 4l4 4-4 4";
export const BOX_PICK = "M2.5 2.5h11v11h-11zM6 6h4v4H6z";
export const CHECKED = "M2.5 2.5h11v11h-11zM5 8l2 2 4-4";
export const UNCHECKED = "M2.5 2.5h11v11h-11z";
export const CHEVRON_UP = "M4 10l4-4 4 4";
export const CHEVRON_LEFT = "M10 4L6 8l4 4";
export const CHEVRON_FIRST = "M8 4L4 8l4 4M12.5 4l-4 4 4 4";
export const CHEVRON_LAST = "M8 4l4 4-4 4M3.5 4l4 4-4 4";
export const COLUMNS = "M2.5 2.5h11v11h-11zM8 2.5v11";
export const COPY = "M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3";
export const DIAMOND = "M8 2.5L13.5 8 8 13.5 2.5 8z";
export const DOWNLOAD = "M8 2.5V10M4.8 7L8 10.2 11.2 7M2.5 13.5h11";
export const UPLOAD = "M8 11V3M4.8 6L8 2.8 11.2 6M2.5 13.5h11";
export const EXPAND = "M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9";
export const GRID = "M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8h11";
export const HALF = "M2.5 2.5h11v11h-11zM13.5 2.5l-11 11";
export const HATCH = "M2.5 2.5h11v11h-11zM2.5 8l5.5-5.5M2.5 13.5l11-11M8 13.5L13.5 8";
export const HLINE = "M2 8h12";
export const VLINE = "M8 2v12";
export const INTEGRAL = "M10.5 2.5c-1.6-.6-2.5.4-2.5 1.8v7.4c0 1.4-.9 2.4-2.5 1.8";
export const MENU = "M2.5 4h11M2.5 8h11M2.5 12h11";
/** Three dots: always opens a menu. */
export const MORE = "M3.5 8h.01M8 8h.01M12.5 8h.01";
export const MOVE = "M8 2v12M2 8h12M6 3.8L8 2l2 1.8M6 12.2L8 14l2-1.8M3.8 6L2 8l1.8 2M12.2 6L14 8l-1.8 2";
export const NEW_WINDOW = "M2.5 2.5h11v11h-11zM8 5v6M5 8h6";
export const PAUSE = "M5.5 3.5v9M10.5 3.5v9";
export const PENCIL = "M10.5 2.5l3 3-7.5 7.5-3.5.5.5-3.5zM9 4l3 3";
export const PIN = "M9.8 2.8l3.4 3.4M10.8 3.8L6.2 8.4 4.6 7.4l-1 1 4 4 1-1-1-1.6 4.6-4.6M5 11l-2.5 2.5";
export const POLAR = "M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 100-11zM8 5.5a2.5 2.5 0 100 5 2.5 2.5 0 100-5zM8 2.5v11M2.5 8h11";
export const POLAR_MAP = "M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 100-11zM5 4v8M8 2.5v11M11 4v8";
export const PRINT = "M4.5 6V2.5h7V6M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7v4h-7z";
export const RESET = "M3 8a5 5 0 101.5-3.5M4 1.8v3h3";
export const RESTORE = "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7";
export const SINGLE = "M3 3h10v10H3z";
export const ROWS = "M2.5 4h11v8h-11z";
export const RING = "M8 4.5a3.5 3.5 0 100 7 3.5 3.5 0 100-7z";
export const SECTOR = "M8 8V2.5A5.5 5.5 0 112.5 8zM8 2.5A5.5 5.5 0 002.5 8";
export const SIDEBAR = "M2.5 2.5h11v11h-11zM6.5 2.5v11M4 5.5h1";
export const SPARK = "M2 11l3-5 3 4 2.5-6L14 9";
export const SWAP = "M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13";
export const TRASH = "M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4M9.3 7v4";
export const ZOOM_RECT = "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10";
/** Tile the windows side by side. */
export const TILE = "M2 3h5v10H2zM9 3h5v10H9z";
/** A dashed box: pick a range on the plot. */
export const MARQUEE = "M2.5 2.5h3M10.5 2.5h3M13.5 5.5v2M13.5 10.5v3M10.5 13.5h-3M5.5 13.5h-3M2.5 10.5v-3M2.5 5.5v-3";
/** Open in the full app (another window). */
export const OPEN_OUT = "M4.5 11.5l7-7M5.5 4.5h6v6";
