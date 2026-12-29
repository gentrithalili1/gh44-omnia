// Pure, so tests/ can load it.
// A folder is one space in Desk: adding one that is already open goes to its space. Herdr's own
// space.new never looks, so the same folder could be open twice.

/** @typedef {{ id: string, folder?: string | null, machine?: string | null }} OpenSpace */

const trimSlash = (/** @type {string} */ folder) => folder.replace(/\/+$/, "");

// The space open on a folder of a machine ("" and null: this computer), the first when there are
// more. A folder inside a space's folder, or a worktree of its repo, is another folder.
/** @template {OpenSpace} T @param {{ spaces: T[], folder: string, machine?: string | null }} params @returns {T | null} */
export const findOpenSpace = ({ spaces, folder, machine = null }) => {
  const wanted = trimSlash(folder);
  if (!wanted) return null;
  return spaces.find((s) => (s.machine || null) === (machine || null) && trimSlash(s.folder ?? "") === wanted) ?? null;
};
