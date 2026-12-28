// Esc in a dialog. Its keys must be bound in the dialog's own context: keys.json gives esc in all of
// gh44-desk to the sidebar (gh44-desk.escape), so neither Herdr's own esc nor an on_key_down gets it.
// In the text fields too, which keep esc to themselves. A menu inside binds its own, deeper, and wins.
/** @param {{ context: string, action: string }} params */
export const getEscapeKeys = ({ context, action }) => [context, `${context} > Input`].map((c) => ({ keystroke: "escape", action, context: c }));
