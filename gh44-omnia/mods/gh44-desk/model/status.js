// Pure, so tests/ can load it.
// The status bar (desk.js renderStatus): the machine of the shown member's space ("This computer"
// when local), that space and its branch, and "n agents · n working" over every agent.
import { getStateCounts, LOCAL_MACHINE } from "./world.js";

export const LOCAL_MACHINE_NAME = "This computer";

/**
 * @param {{ world: import("./world.js").DeskWorld, stage: string | null }} params
 * @returns {{ machine: string, place: string | null, counts: string }}
 */
export const getStatusLine = ({ world, stage }) => {
  const m = stage ? world.members.find((x) => x.id === stage) ?? null : null;
  const space = m?.space ? world.spaces.find((s) => s.id === m.space) ?? null : null;
  const branch = m?.branch ?? space?.branch ?? null;
  const working = getStateCounts({ members: world.members }).working;
  return {
    machine: space && space.machine !== LOCAL_MACHINE ? space.machine : LOCAL_MACHINE_NAME,
    place: space ? [space.name, branch].filter(Boolean).join(" · ") : null,
    counts: `${world.members.length} agents · ${working} working`,
  };
};
