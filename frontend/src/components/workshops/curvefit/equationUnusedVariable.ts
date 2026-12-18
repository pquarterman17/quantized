// The message for a custom equation that never uses its variable (pure).

/** The equation never uses its variable: every name in it became a fit parameter, so a mistyped x
 *  (`t` for `x`) fits a constant. Said plainly, naming the parameters that may be the variable. */
export function unusedVariableMessage(variable: string, names: readonly string[]): string {
  const list = names.length > 0 ? ` These names were treated as fit parameters: ${names.join(", ")}.` : "";
  return `The equation does not use ${variable}, so the model is a constant.${list} If one of them is your variable, write it as ${variable}.`;
}
