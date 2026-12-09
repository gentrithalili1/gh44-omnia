// The custom views as saved (views.js) and the picked layout: read, change, delete.

import { shared, setShared } from "herdr";
import { getAgentsLayout, AGENTS_LAYOUT_STORE } from "./groupAgents.js";
import { readAgentViews, deleteView, AGENT_VIEWS_STORE, CUSTOM_LAYOUT_PREFIX } from "./views.js";
import { request } from "./common.js";

// The custom views (views.js) and the picked view; a custom view that's gone is By status.
export const agentViews = () => readAgentViews(shared(AGENT_VIEWS_STORE));
/** @param {(views: import("./views.js").AgentView[]) => import("./views.js").AgentView[]} change */
export const saveAgentViews = (change) => setShared(AGENT_VIEWS_STORE, { views: change(agentViews()) });
/** @param {string} prefix */
export const newViewPartId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const currentLayout = () => getAgentsLayout({ saved: shared(AGENTS_LAYOUT_STORE), views: agentViews() });
// Pinning only shows in By status, the one view with a Pinned group.
export const isPinnable = () => currentLayout() === "status";

// Deletes a view: the list falls back to By status, and its agents lose their section labels.
/** @param {string} viewId */
export const removeView = (viewId) => {
  saveAgentViews((views) => deleteView({ views, viewId }));
  if (shared(AGENTS_LAYOUT_STORE) === `${CUSTOM_LAYOUT_PREFIX}${viewId}`) setShared(AGENTS_LAYOUT_STORE, "status");
  request({ kind: "clearSectionLabels", viewId, sectionIds: null });
};
