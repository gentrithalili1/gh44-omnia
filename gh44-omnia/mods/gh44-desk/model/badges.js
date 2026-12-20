// Pure, so tests/ can load it.
// The tab row's signals on Overview and Changes (desk.js renderTabs): Overview gets an ochre dot
// when something waits on you in the team's task (open decisions plus blockers), Changes the
// count of changed files after its icon. Inputs are the task doc (slice 5.1) and the change
// groups (5.3); until those land the tab row passes null and both stay off.

/**
 * @typedef {{ decisions?: { state?: string }[] | null, blockers?: unknown[] | null }} TaskLike
 * @typedef {{ files?: unknown[] | null }} ChangeGroupLike
 * @typedef {import("../ui/kit.js").Badge} Badge
 */

// Open decisions plus blockers: the things the task waits on you for.
/** @param {{ task: TaskLike | null | undefined }} params */
export const getOpenCount = ({ task }) => {
  if (!task) return 0;
  const decisions = (task.decisions ?? []).filter((d) => d?.state === "open").length;
  return decisions + (task.blockers ?? []).length;
};

/** @param {{ groups: ChangeGroupLike[] | null | undefined }} params */
export const getFileCount = ({ groups }) => (groups ?? []).reduce((n, g) => n + (g?.files ?? []).length, 0);

// Both badges with the numbers their labels use: "Overview · 2 open", "Changes, 5 files".
/**
 * @param {{ task?: TaskLike | null, groups?: ChangeGroupLike[] | null }} params
 * @returns {{ overview: { open: number, badge: { kind: "dot" } | null }, changes: { files: number, badge: { kind: "count", n: number } | null } }}
 */
export const getRightBadges = ({ task = null, groups = null }) => {
  const open = getOpenCount({ task });
  const files = getFileCount({ groups });
  return {
    overview: { open, badge: open > 0 ? { kind: "dot" } : null },
    changes: { files, badge: files > 0 ? { kind: "count", n: files } : null },
  };
};
