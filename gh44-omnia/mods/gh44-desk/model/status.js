// Pure, so tests/ can load it.
// The status bar (desk.js renderStatus): the machine of the shown member's space ("This computer"
// when local), that space and its branch, and "n agents · n working" over every agent. A shell tab
// (slice 3.6) names its terminal's space instead: shellSpace, the space id. Round 4 brings back what
// gh44-omnia's workspace-status bar showed: "n need you" when agents wait, and the palette hint.
import { getStateCounts, LOCAL_MACHINE } from "./world.js";

const LOCAL_MACHINE_NAME = "This computer";

/**
 * @param {{ world: import("./world.js").DeskWorld, stage: string | null, shellSpace?: string | null }} params
 * @returns {{ machine: string, place: string | null, hue: string | null, branch: string | null, counts: string, needs: string | null }}
 */
export const getStatusLine = ({ world, stage, shellSpace = null }) => {
  const m = stage ? world.members.find((x) => x.id === stage) ?? null : null;
  const spaceId = m ? m.space : shellSpace;
  const space = spaceId ? world.spaces.find((s) => s.id === spaceId) ?? null : null;
  const branch = m?.branch ?? space?.branch ?? null;
  const { working, needs, blocked } = getStateCounts({ members: world.members });
  const waiting = needs + blocked;
  return {
    machine: space && space.machine !== LOCAL_MACHINE ? space.machine : LOCAL_MACHINE_NAME,
    place: space?.name ?? null,
    hue: space?.hue ?? null,
    branch: space ? branch : null,
    counts: `${world.members.length} agents · ${working} working`,
    needs: waiting > 0 ? `${waiting} ${waiting === 1 ? "needs" : "need"} you` : null,
  };
};

const MAC_KEYS = /** @type {Record<string, string>} */ ({ cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧", enter: "↵", escape: "esc" });

// A keys.json chord as the Mac shows it ("cmd-shift-p" → "⌘⇧P"), for the palette hint; null when
// nothing is bound.
/** @param {string | null | undefined} keys */
export const getKeyLabel = (keys) => {
  if (!keys) return null;
  const parts = keys.split("-");
  return parts.map((p, i) => MAC_KEYS[p] ?? (i === parts.length - 1 && p.length === 1 ? p.toUpperCase() : p)).join("");
};
