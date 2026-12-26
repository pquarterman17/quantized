// The chrome icons' drawings (16x16 grid, 1.4 stroke, `currentColor`), drawn by
// `lib/Icon`. `lib/glyphs.ts` names the app's characters;
// these are the marks that are no longer drawn as characters. This half is in
// the startup bundle: a mark only lazy panels draw goes in `glyphPathsPanels.ts`.
// One name per drawing and one drawing per name (`glyphPaths.test.ts`).

/** Dismisses chrome (a window, chip, banner or panel). Never removes data. */
export const CLOSE = "M4 4l8 8M12 4l-8 8";
/** Removes a row from a list. */
export const MINUS = "M3 8h10";
export const PLUS = "M8 3v10M3 8h10";
export const CHECK = "M3 8.5l3.2 3L13 4.5";
/** A filled mark: draw it with `solid`. */
export const DOT = "M8 5a3 3 0 100 6 3 3 0 100-6z";
export const CHEVRON_DOWN = "M4 6l4 4 4-4";
export const CHEVRON_RIGHT = "M6 4l4 4-4 4";
export const ARROW_UP = "M8 13V3M4 7l4-4 4 4";
export const ARROW_DOWN = "M8 3v10M4 9l4 4 4-4";
export const GEAR = "M8 5.8a2.2 2.2 0 100 4.4 2.2 2.2 0 100-4.4zM8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6L5 5M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4";
export const SEARCH = "M7 3a4 4 0 100 8 4 4 0 100-8zM10 10l3.5 3.5";
export const LOCATE = "M8 4a4 4 0 100 8 4 4 0 100-8zM8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3";
export const STAR = "M8 2l1.8 3.9 4.2.4-3.2 2.8 1 4.2L8 11.1l-3.8 2.2 1-4.2L2 6.3l4.2-.4z";
export const WARNING = "M8 2.5l6 11H2zM8 6.5v3.2M8 11.6v.1";
export const RETRY = "M13 8a5 5 0 11-1.5-3.5M12 1.8v3h-3";
export const DOCK_LEFT = "M13.5 8H6M9 5L6 8l3 3M3 3v10";
export const DOCK_RIGHT = "M2.5 8H10M7 5l3 3-3 3M13 3v10";
/** Three dots: always opens a menu. */
export const MORE = "M3.5 8h.01M8 8h.01M12.5 8h.01";
