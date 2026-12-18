// The built-in Plot Recipe id marker, apart from the recipes themselves (lib/builtinPlotRecipes.ts) so the always-loaded recipe
// matcher can ask "is this one built in?" without pulling the recipe list into the entry chunk.
export const BUILTIN_ID_PREFIX = "builtin:";

/** Is `id` one of the fixed built-in Plot Recipe ids? A pure string check (never looks the id up in the list). */
export const isBuiltinPlotRecipeId = (id: string): boolean => id.startsWith(BUILTIN_ID_PREFIX);
