// Cmd-click on a lead's agent link (agentLink.js): focus that agent's pane, as a row in the Agents
// tab does. Other URLs pass to the next handler, so they open as usual.
import { agents, run, notify } from "herdr";
import { getAgentLinkAddress } from "./agentLink.js";

/** @param {import("herdr").LinkClick} click */
export function handleLink(click) {
  if (click.link.kind !== "url") return "pass";
  const address = getAgentLinkAddress(click.link.url);
  if (!address) return "pass";
  const agent = agents().find((a) => a.address === address);
  if (!agent) {
    notify({ title: `Agent ${address} is gone`, body: "Its terminal ended or is on another machine.", level: "info" });
    return "handled";
  }
  run("pane.focus", { pane: agent.pane });
  return "handled";
}
