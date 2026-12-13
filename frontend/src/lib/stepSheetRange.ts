// A recorded signal step keeps the rows it was recorded on (`params.recipe.fitRange`) exactly as recorded: scripts,
// templates and every other worksheet read it. A row insert or delete on the ONE worksheet it ran on (`params.input.id`)
// moves a copy of that range, stored beside the input reference as `params.input.fitRange`, and only a run that reads
// that worksheet uses it (`paramsForSheet`). The first edit starts from the recorded range, later edits move the stored
// one (store/recipeRowShift). Editing the step's range drops the copy (the edit would be ignored on that sheet), and a
// saved template drops it (a template is bound to no sheet). rc3 ignores the nested key and reads the recorded rows.
// A two-source (cross-correlation) step moves its SECOND sheet's window the same way, in `params.secondaryInput`
// ({ id, fitRange }): a run swaps it in when the second sheet it reads is that `id` (after any replay-map rewrite).
// Pure: no store, no React.

type Obj = Record<string, unknown>;

/** `params` as a run that reads worksheet `sheetId` must read them: the sheet's own moved rows when it has any, for the
 *  first sheet (`input`) and for a second sheet (`secondaryInput`, matched by the recipe's second source id). */
export function paramsForSheet(params: Obj, sheetId: string | null | undefined): Obj {
  const input = params["input"] as { id?: unknown; fitRange?: unknown } | undefined;
  const recipe = params["recipe"] as (Obj & { secondarySource?: Obj }) | undefined;
  if (!recipe) return params;
  let next: Obj = recipe;
  if (input?.fitRange && sheetId != null && input.id === sheetId) next = { ...next, fitRange: input.fitRange };
  const moved = params["secondaryInput"] as { id?: unknown; fitRange?: unknown } | undefined;
  const second = recipe.secondarySource;
  if (moved?.fitRange && second && moved.id === second["datasetId"]) next = { ...next, secondarySource: { ...second, fitRange: moved.fitRange } };
  return next === recipe ? params : { ...params, recipe: next };
}

/** `params` without the moved rows (a template, or a step whose range was edited). */
export function withoutSheetRange(params: Obj): Obj {
  const input = params["input"] as Obj | undefined;
  const hasInput = !!input && "fitRange" in input;
  if (!hasInput && !("secondaryInput" in params)) return params;
  const { secondaryInput: _second, ...rest } = params;
  if (!hasInput) return rest;
  const { fitRange: _held, ...inputRest } = input!;
  return { ...rest, input: inputRest };
}
