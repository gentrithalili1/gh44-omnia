// The Agents section's lens (omnia.desk.lens): ⌥1 By space, ⌥2 By status (slice 2.2), ⌥3 By
// leader, the custom views at ⌥4… (slice 2.8). Thin.
import { getLensAt } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readViewIds } from "./views.js";

// ⌥n, from the tab row's `view` command. Merged has no lens: nothing happens there.
/** @param {{ n: number }} params */
export const setLensAt = ({ n }) => {
  const lens = getLensAt({ n, side: String(readStore("side")), viewIds: readViewIds() });
  if (lens) writeStore({ name: "lens", value: lens });
};
