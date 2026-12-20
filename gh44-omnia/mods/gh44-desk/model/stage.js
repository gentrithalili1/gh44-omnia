// Pure, so tests/ can load it.
// The heads' words (desk.js island, 03 §4.2): a lead's "n sub agents" and how full a context is
// ("83k ctx"), the head width where the diff and shell heads drop pieces, and Focus's zoom.

const THOUSAND = 1000;
// The comp hides the head's context line and the mode labels below this island width (desk.css
// @container max-width 560px).
export const NARROW_HEAD_W = 560;

// "1 sub agent", "3 sub agents".
/** @param {number} n */
export const getChildrenText = (n) => `${n} ${n === 1 ? "sub agent" : "sub agents"}`;

// "83k ctx" from a token count (lib/pane/context.js getContextTokens); under a thousand the count.
/** @param {number | null} tokens */
export const getContextText = (tokens) => {
  if (tokens === null || !Number.isFinite(tokens) || tokens <= 0) return null;
  return tokens < THOUSAND ? `${tokens} ctx` : `${Math.round(tokens / THOUSAND)}k ctx`;
};

// The demo world's context as the comp writes it ("61k") → "61k ctx".
/** @param {string | null | undefined} ctx */
export const getDemoContextText = (ctx) => (ctx ? `${ctx} ctx` : null);

// Round 6: the stage shows the team's own panes, the lead on top and its children in a row under
// it, so Stage never zooms. Focus is the stage member alone: Desk zooms its pane, and when the tab
// leaves Focus it ends the zoom it made (deskZoom: the tab it zoomed; the zoom follows the focused
// pane, so the pane may differ by then), never one the person made with a pane head's
// zoom or ⌘⇧↵. Herdr's zoom is the tab's and follows its focused pane, so a zoomed tab needs
// nothing more; a lone pane needs no zoom, and Herdr refuses one.
/** @typedef {{ pane: string, tab: string, zoomed?: boolean }} StagePane */
/** @typedef {{ kind: "zoom" | "unzoom", pane: string } | null} ZoomStep */
/** @param {{ pane: string, layout: string | null, panes: StagePane[], deskZoom: string | null }} params @returns {ZoomStep} */
export const getZoomStep = ({ pane, layout, panes, deskZoom }) => {
  const own = panes.find((p) => p.pane === pane);
  if (!own) return null;
  const tabPanes = panes.filter((p) => p.tab === own.tab);
  const zoomed = tabPanes.find((p) => p.zoomed === true) ?? null;
  if ((layout ?? "stage") === "focus") return tabPanes.length >= 2 && !zoomed ? { kind: "zoom", pane } : null;
  return zoomed && own.tab === deskZoom ? { kind: "unzoom", pane: zoomed.pane } : null;
};

// What the stage's zoom depends on: the member's pane, the layout and the panes its tab holds. A
// new key (a child's pane joins the tab, which ends Herdr's zoom; a split closes) asks again.
/** @param {{ pane: string, layout: string | null, panes: StagePane[] }} params */
export const getStageZoomKey = ({ pane, layout, panes }) => {
  const own = panes.find((p) => p.pane === pane);
  const ids = own ? panes.filter((p) => p.tab === own.tab).map((p) => p.pane).sort() : [];
  return `${pane}|${layout ?? "stage"}|${ids.join(",")}`;
};
