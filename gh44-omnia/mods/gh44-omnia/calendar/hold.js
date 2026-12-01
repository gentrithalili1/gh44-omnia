// Quiet during meetings: the toasts Home, Slack, GitHub and Linear raise while I am in a meeting are
// held, and shown once it ends as one summary ("3 updates while you were in Standup"). Pure, so
// tests/ can load it without Herdr; the Calendar tab (view.js) keeps the held ones in shared state.

/** @typedef {{ title: string, body: string, level: string, action: { name: string } | null }} Toast */
// meetingTitle: the meeting the first held toast came in; back-to-back meetings keep holding.
/** @typedef {{ meetingTitle: string, toasts: Toast[] }} HeldToasts */

// The held toasts the summary's body names; the count names them all.
const MAX_NAMED = 3;
const SEPARATOR = " · ";
const LEVEL_ORDER = ["error", "warning", "info", "success"];

// A new toast: shown now, or held while in a meeting.
/**
 * @param {{ held: HeldToasts | null, toast: Toast, meeting: { title: string } | null }} params
 * @returns {{ status: "show" } | { status: "held", held: HeldToasts }}
 */
export function holdToast({ held, toast, meeting }) {
  if (!meeting) return { status: "show" };
  return { status: "held", held: { meetingTitle: held?.meetingTitle ?? meeting.title, toasts: [...(held?.toasts ?? []), toast] } };
}

// Once no meeting runs: the toast that sums up the held ones (a single one as it was), and nothing held.
/**
 * @param {{ held: HeldToasts | null, meeting: { title: string } | null }} params
 * @returns {{ summary: Toast | null, held: HeldToasts | null }}
 */
export function releaseToasts({ held, meeting }) {
  if (!held || held.toasts.length === 0) return { summary: null, held: null };
  if (meeting) return { summary: null, held };
  const [first] = held.toasts;
  if (held.toasts.length === 1) return { summary: first, held: null };
  const level = LEVEL_ORDER.find((l) => held.toasts.some((t) => t.level === l)) ?? "info";
  return {
    summary: {
      title: `${held.toasts.length} updates while you were in ${held.meetingTitle}`,
      body: held.toasts.slice(0, MAX_NAMED).map((t) => t.title).join(SEPARATOR), level, action: { name: "gh44-omnia.home" },
    },
    held: null,
  };
}

// The held toasts as shared state keeps them, read back safely.
/** @param {unknown} saved @returns {HeldToasts | null} */
export function readHeldToasts(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  if (typeof s.meetingTitle !== "string" || !Array.isArray(s.toasts)) return null;
  const toasts = s.toasts.filter((t) => t && typeof t.title === "string").map((t) => ({
    title: String(t.title), body: typeof t.body === "string" ? t.body : "", level: typeof t.level === "string" ? t.level : "info",
    action: typeof t.action?.name === "string" ? { name: t.action.name } : null,
  }));
  return { meetingTitle: s.meetingTitle, toasts };
}
