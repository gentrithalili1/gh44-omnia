// A click on a lead's agent link in a terminal ([7 · polish](http://omnia.localhost/agent/t2cp)):
// put that agent on the stage and focus its pane, as its sidebar row and Clean's link do
// (parts/clean.js), never a browser. gh44-omnia does this in gh44-agents/link.js; the gh44-desk
// layout's link_handlers sends terminal links here. Any other URL passes, so it opens as usual.
import { getAgentLinkAddress } from "./lib/agents/agentLink.js";
import { putOnStage } from "./io/stage.js";
import { showToast } from "./io/toasts.js";

/** @type {import("herdr").HandleLink} */
export const handleLink = (click) => {
  if (click.link.kind !== "url") return "pass";
  const address = getAgentLinkAddress(click.link.url);
  if (!address) return "pass";
  if (putOnStage({ id: address }).status === "unknown") showToast({ text: `Agent ${address} is gone: its terminal ended or is on another machine.` });
  return "handled";
};
