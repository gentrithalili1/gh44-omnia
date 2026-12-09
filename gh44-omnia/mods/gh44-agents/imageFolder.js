// A start's pasted images on disk: the temporary folder they wait in until the new agent has them.

import { exec } from "herdr";

/** @typedef {{ dir: string, files: string[], images: import("./handover.js").HandoverImage[], text: string }} ImageDelivery */

// Start with pasted images: they go to a temporary folder (mktemp -d, its owner's only), each a
// PNG decoded from the box's base64 (DECODE_IMAGE: $1 the base64 file, deleted, $2 the PNG). The
// list copy pastes them into the new agent (deliverImages) and deletes each file once pasted, and
// the folder at the end or on any failure.
export const IMAGE_FOLDER_PREFIX = "omnia-images";

// Deletes a start's image folder: only a folder mktemp made for it.
/** @param {string} dir */
export async function removeImageFolder(dir) {
  if (!(dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
}
