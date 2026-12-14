// A start's pasted images on disk: the temporary folder they wait in until the new agent has them.

import { exec } from "herdr";

// Pasted images: each New agent box writes them to a temporary folder of its own (mktemp -d, its
// owner's only) the moment they are pasted. The new agent's task names each file by path, so
// Claude reads it and a lead can pass it to its children. A box closed without a start removes
// its folder; a started one stays a day (main.js SWEEP_IMAGE_FOLDERS); macOS also clears it on restart.
export const IMAGE_FOLDER_PREFIX = "omnia-images";

// Deletes a box's image folder: only a folder mktemp made for it.
/** @param {string} dir */
export async function removeImageFolder(dir) {
  if (!(dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
}
