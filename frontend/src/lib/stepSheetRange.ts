// A recorded signal step keeps the rows it was recorded on (`params.recipe.fitRange`) exactly as recorded: scripts,
// templates and every other worksheet read it. A row insert or delete on the ONE worksheet it ran on (`params.input.id`)
// moves a copy of that range, stored beside the input reference as `params.input.fitRange`, and only a run that reads
// that worksheet uses it (`paramsForSheet`). The first edit starts from the recorded range, later edits move the stored
// one (store/recipeRowShift). Editing the step's range drops the copy (the edit would be ignored on that sheet), and a
// saved template drops it (a template is bound to no sheet). rc3 ignores the nested key and reads the recorded rows.
// Pure: no store, no React.

type Obj = Record<string, unknown>;

/** `params` as a run that reads worksheet `sheetId` must read them: the sheet's own moved rows when it has any. */
export function paramsForSheet(params: Obj, sheetId: string | null | undefined): Obj {
  const input = params["input"] as { id?: unknown; fitRange?: unknown } | undefined;
  const recipe = params["recipe"] as Obj | undefined;
  if (!input?.fitRange || !recipe || sheetId == null || input.id !== sheetId) return params;
  return { ...params, recipe: { ...recipe, fitRange: input.fitRange } };
}

/** `params` without the one worksheet's moved rows (a template, or a step whose range was edited). */
export function withoutSheetRange(params: Obj): Obj {
  const input = params["input"] as Obj | undefined;
  if (!input || !("fitRange" in input)) return params;
  const { fitRange: _held, ...rest } = input;
  return { ...params, input: rest };
}
