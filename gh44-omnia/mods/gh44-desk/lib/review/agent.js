// Which agent the Review tab follows, and the files its transcript edited. Pure, so tests/ can load it without Herdr.

// The agent the tab shows: its address, name, folder and branch.
/** @typedef {{ address: string, name: string, folder: string | null, branch: string | null }} ReviewAgent */

// Another agent focused: the tab moves to it. The panel or a plain shell focused: it stays.
/** @param {{ prev: ReviewAgent | null, focused: import("../context/client.js").FocusedTab | null }} params @returns {ReviewAgent | null} */
export function nextAgent({ prev, focused }) {
  if (!focused?.isAgent || !focused.terminal) return prev;
  const next = { address: focused.terminal, name: focused.tabName, folder: focused.folder, branch: focused.branch };
  const isSame = prev !== null && prev.address === next.address && prev.name === next.name && prev.folder === next.folder && prev.branch === next.branch;
  return isSame ? prev : next;
}

// The tool calls that change a file, as grep -o prints them from the transcript: one per line,
// cut right after the file_path's closing quote.
export const EDIT_CALL = '"name":"(Edit|MultiEdit|Write)","input":\\{"file_path":"([^"\\\\]|\\\\.)*"';

// The repo paths the agent edited, once each, in first-edit order; files outside the repo left out.
/** @param {{ output: string, root: string }} params @returns {string[]} */
export function readEditedFiles({ output, root }) {
  const prefix = `${root.replace(/\/$/, "")}/`;
  const paths = output.split("\n").flatMap((line) => {
    try {
      const path = JSON.parse(`{${line}}}`)?.input?.file_path;
      return typeof path === "string" && path.startsWith(prefix) ? [path.slice(prefix.length)] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(paths)];
}
