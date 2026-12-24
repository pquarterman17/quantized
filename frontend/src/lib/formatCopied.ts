// Has Copy Format run this session? A flag on its own, so the menu's enablement
// (commands/menuAvailability.ts) can ask without loading the format code
// (lib/graphTemplateCommands.ts), which sets it.

export const formatCopied = { current: false };
