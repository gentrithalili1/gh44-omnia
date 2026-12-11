// A start's pasted images on disk: the temporary folder they wait in until the new agent has them.

import { exec } from "herdr";

/** @typedef {{ dir: string, files: string[] }} ImageFiles */

// Start with pasted images: they go to a temporary folder (mktemp -d, its owner's only), each a
// PNG decoded from the box's base64 (DECODE_IMAGE: $1 the base64 file, deleted, $2 the PNG). The
// new agent's task names each file by path, so Claude reads it and a lead can pass it to its
// children. The folder stays a day (main.js SWEEP_IMAGE_FOLDERS); macOS also clears it on restart.
export const IMAGE_FOLDER_PREFIX = "omnia-images";

// Deletes a start's image folder: only a folder mktemp made for it.
/** @param {string} dir */
export async function removeImageFolder(dir) {
  if (!(dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
}
