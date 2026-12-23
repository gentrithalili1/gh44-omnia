// A lead's link to one of its children: [name](http://omnia.localhost/agent/<terminal address>).
// Claude Code prints it as an OSC 8 link; Cmd-click in Herdr reaches link.js, which focuses that pane.
// Pure: link.js and the tests import it.

export const AGENT_LINK_HOST = "omnia.localhost";
const AGENT_PATH = /^\/agent\/([A-Za-z0-9_-]+)\/?$/;

/** The terminal address an agent link names, or null for any other URL. */
export function getAgentLinkAddress(url) {
  /** @type {URL} */
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.hostname !== AGENT_LINK_HOST || parsed.port !== "") return null;
  return parsed.pathname.match(AGENT_PATH)?.[1] ?? null;
}
