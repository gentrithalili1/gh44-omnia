// What the GitHub tab's filters offer, read with gh: an org's teams, a repo's labels and people.
// lib/omnia/github.js reads the same but answers an empty list when gh fails, which would be kept as
// the truth: here a failure throws. Thin.
import { exec } from "herdr";

/** @typedef {{ value: string, label: string, isMine: boolean }} TeamOption */
/** @typedef {{ login: string, name: string }} PersonOption */

const TIMEOUT_MS = 60_000;
const PAGE = "pageInfo { hasNextPage endCursor }";
const TEAMS = `query($org: String!, $logins: [String!], $endCursor: String) { organization(login: $org) { teams(first: 100, after: $endCursor, userLogins: $logins) { ${PAGE} nodes { name combinedSlug } } } }`;
const LABELS = `query($owner: String!, $name: String!, $endCursor: String) { repository(owner: $owner, name: $name) { labels(first: 100, after: $endCursor) { ${PAGE} nodes { name } } } }`;
const PEOPLE = `query($owner: String!, $name: String!, $endCursor: String) { repository(owner: $owner, name: $name) { assignableUsers(first: 100, after: $endCursor) { ${PAGE} nodes { login name } } } }`;
// A person's own repo: its owner is no organization, so it has no teams.
const NO_ORG = /could not resolve to an organization/i;

// Every page, as rows of cells.
/** @param {{ query: string, fields: string[], jq: string }} params @returns {Promise<string[][]>} */
const read = async ({ query, fields, jq }) => {
  const r = await exec("gh", ["api", "graphql", "--paginate", "-f", `query=${query}`, ...fields.flatMap((f) => ["-f", f]), "--jq", jq], { timeout: TIMEOUT_MS });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || "gh gave no reason");
  return r.stdout.split("\n").filter(Boolean).map((/** @type {string} */ line) => line.split("\t"));
};

/** @param {{ org: string, login?: string }} params */
const readTeams = ({ org, login }) => read({
  query: TEAMS, fields: [`org=${org}`, ...(login ? [`logins[]=${login}`] : [])], jq: ".data.organization.teams.nodes[] | [.combinedSlug, .name] | @tsv",
});

// The org's teams, mine marked. A secret team is only among mine.
/** @param {{ org: string, login: string }} params @returns {Promise<TeamOption[]>} */
export const loadTeams = async ({ org, login }) => {
  try {
    const [all, mine] = await Promise.all([readTeams({ org }), readTeams({ org, login })]);
    const isMine = new Set(mine.map(([value]) => value));
    return [...new Map([...mine, ...all].map(([value, label]) => [value, { value, label: label || value.split("/").pop() || value, isMine: isMine.has(value) }])).values()];
  } catch (error) {
    if (NO_ORG.test(String(error))) return [];
    throw error;
  }
};

/** @param {string} repo */
const toFields = (repo) => {
  const [owner, name] = repo.split("/");
  return [`owner=${owner}`, `name=${name}`];
};

/** @param {string} repo @returns {Promise<string[]>} */
export const loadLabels = async (repo) => (await read({ query: LABELS, fields: toFields(repo), jq: ".data.repository.labels.nodes[] | [.name] | @tsv" })).map(([name]) => name);

// The people a PR can be assigned to.
/** @param {string} repo @returns {Promise<PersonOption[]>} */
export const loadPeople = async (repo) => (
  await read({ query: PEOPLE, fields: toFields(repo), jq: ".data.repository.assignableUsers.nodes[] | [.login, .name // \"\"] | @tsv" })
).map(([login, name = ""]) => ({ login, name: name.trim() }));
