// Keys as they are bound now, for the hints Desk draws.
import { keys } from "herdr";
import { getKeyLabel } from "../model/status.js";
import { keepForRun } from "./runCache.js";

// The command palette's key ("⌘⇧P"), or null when nothing is bound (workspace-status's rule).
// Listing every key takes about 1 ms and more than one part shows this one: read once per run.
export const readPaletteKey = () => keepForRun("paletteKey", () => {
  const bound = /** @type {any[]} */ (keys() ?? []).find((k) => k.section === "global" && k.action === "app.palette");
  return getKeyLabel(bound?.keys);
});
