// Pure, so tests/ can load it.
// Rules (04 V1) and filter tokens (gap 7), desk.js 157–215: a rule is { field, op, value } with field
// status, space, lead, machine or name and op "is" or "not". Rules on one field: any "is" may match
// and every "is not" must hold; different fields must all hold. Search tokens are the same objects,
// so a filter saves as a view section unchanged (V2, slice 2.10); custom views (2.8) claim teams
// with them.
import { STATE_WORDS } from "./states.js";
import { LOCAL_MACHINE } from "./world.js";

/**
 * @typedef {"status" | "space" | "lead" | "machine" | "name"} RuleField
 * @typedef {{ field: RuleField, op: "is" | "not", value: string }} Rule
 * @typedef {{ id: string, name: string, lead?: string | null, root?: string, space?: string | null, state: string, label?: string }} RuleMember
 * @typedef {{ id: string, name: string, machine?: string | null }} RuleSpace
 * @typedef {{ spaces: RuleSpace[], members: RuleMember[] }} RuleWorld
 */

// Field names as menus and the editor say them, and the keys a token is typed with.
export const FIELD = { status: "status", space: "space", lead: "lead", machine: "machine", name: "name" };
const TOKEN_FIELD = { is: "status", space: "space", lead: "lead", on: "machine" };
const FIELD_TOKEN = { status: "is", space: "space", lead: "lead", machine: "on" };
export const STATUS_VALUES = ["needs", "blocked", "working", "idle", "done", "unseen"];
// `is:closed`: the search's Recently closed filter. Only closed agents carry it, so it is a search
// filter, not a view rule (views claim live teams).
export const CLOSED_STATUS = "closed";
const STATUS_ALIAS = { "needs-you": "needs", "not-seen": "unseen", new: "unseen" };
// `on:this` and `on:this-computer` name this machine.
const THIS_MACHINE = ["this", "this-computer"];
// Quiet agents work without output: a status rule counts them as working (03 §4.5).
const WORKING_STATES = ["working", "quiet"];

// Copy from comps/b/desk.js, verbatim.
export const RULE_COPY = {
  thisComputer: "this computer",
  thisComputerTitle: "This computer",
  closedLead: "a closed lead",
  notSeen: "not seen",
  notSeenTitle: "Not seen",
  closed: "recently closed",
  closedTitle: "Recently closed",
  contains: " contains ",
  isNot: " is not ",
  is: " is ",
};

/** @param {string} name */
const shortSpace = (name) => name.replace(/^gh44-/, "");

/** @param {RuleWorld} world @param {string} id */
const memberOf = (world, id) => world.members.find((m) => m.id === id) ?? null;

/** @param {RuleWorld} world @param {string} id */
const spaceOf = (world, id) => world.spaces.find((s) => s.id === id) ?? null;

// The machine words a token accepts: "this computer" for the local one.
/** @param {string} machine */
const getMachineName = (machine) => (machine === LOCAL_MACHINE ? RULE_COPY.thisComputer : machine);

// Every machine with a space in this window, in space order (desk.js machinesList).
/** @param {RuleWorld} world @returns {string[]} */
export const getMachines = (world) => [...new Set(world.spaces.map((s) => s.machine ?? LOCAL_MACHINE))];

// The leads a `lead:` hint and the picker offer: top agents with a team (desk.js leadsList).
/** @param {RuleWorld} world @returns {RuleMember[]} */
export const getLeads = (world) => world.members.filter((m) => !m.lead && world.members.some((x) => x.lead === m.id));

/** @param {Rule} a @param {Rule} b */
export const isSameRule = (a, b) => a.field === b.field && a.value === b.value;

// One rule against one agent (desk.js ruleHit). unseen: the not-seen set (model/unseen.js).
/** @param {{ member: RuleMember, rule: Rule, world: RuleWorld, unseen?: ReadonlySet<string> | null }} params */
export const ruleHit = ({ member, rule, world, unseen = null }) => {
  switch (rule.field) {
    case "status":
      if (rule.value === "unseen") return Boolean(unseen?.has(member.id));
      if (rule.value === "working") return WORKING_STATES.includes(member.state);
      return member.state === rule.value;
    case "space":
      return member.space === rule.value;
    case "lead":
      return (member.root ?? member.id) === rule.value;
    case "machine": {
      const space = member.space ? spaceOf(world, member.space) : null;
      return Boolean(space) && (space?.machine ?? LOCAL_MACHINE) === rule.value;
    }
    case "name": {
      const text = String(member.label ?? member.name).toLowerCase();
      return Boolean(rule.value) && text.includes(rule.value.toLowerCase());
    }
    default:
      return false;
  }
};

// Every rule against one agent (desk.js matches): any-of within a field, all-of across fields.
/** @param {{ member: RuleMember, rules: Rule[], world: RuleWorld, unseen?: ReadonlySet<string> | null }} params */
export const matches = ({ member, rules, world, unseen = null }) => {
  /** @type {Map<string, Rule[]>} */
  const byField = new Map();
  for (const r of rules) byField.set(r.field, [...(byField.get(r.field) ?? []), r]);
  return [...byField.values()].every((list) => {
    const pos = list.filter((r) => r.op !== "not");
    const neg = list.filter((r) => r.op === "not");
    const hit = (/** @type {Rule} */ rule) => ruleHit({ member, rule, world, unseen });
    return (pos.length === 0 || pos.some(hit)) && neg.every((r) => !hit(r));
  });
};

// A rule's value in words (desk.js valueLabel): "needs you", "gh44-theme", "Omnia redesign", "this computer".
/** @param {{ rule: Rule, world: RuleWorld }} params */
export const valueLabel = ({ rule, world }) => {
  switch (rule.field) {
    case "status":
      if (rule.value === CLOSED_STATUS) return RULE_COPY.closed;
      return rule.value === "unseen" ? RULE_COPY.notSeen : String(STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (rule.value)] ?? rule.value).toLowerCase();
    case "space":
      return spaceOf(world, rule.value)?.name ?? rule.value;
    case "lead":
      return memberOf(world, rule.value)?.name ?? RULE_COPY.closedLead;
    case "machine":
      return getMachineName(rule.value);
    default:
      return `“${rule.value}”`;
  }
};

// "space is gh44-theme": menus, tooltips, the editor (desk.js ruleText).
/** @param {{ rule: Rule, world: RuleWorld }} params */
export const ruleText = ({ rule, world }) => {
  const verb = rule.field === "name" ? RULE_COPY.contains : rule.op === "not" ? RULE_COPY.isNot : RULE_COPY.is;
  return `${FIELD[rule.field]}${verb}${valueLabel({ rule, world })}`;
};

// "space:theme", "-is:done", "lead:\"Omnia redesign\"": the token as it is typed (desk.js tokenText).
/** @param {{ rule: Rule, world: RuleWorld }} params */
export const tokenText = ({ rule, world }) => {
  let value = rule.value;
  if (rule.field === "space") value = shortSpace(spaceOf(world, rule.value)?.name ?? rule.value);
  if (rule.field === "lead") {
    value = memberOf(world, rule.value)?.name ?? rule.value;
    if (/\s/.test(value)) value = `"${value}"`;
  }
  const key = rule.field === "name" ? FIELD.name : FIELD_TOKEN[rule.field];
  return `${rule.op === "not" ? "-" : ""}${key}:${value}`;
};

// One typed token to a rule (desk.js parseToken): a value matches by its start (case ignored), a
// space by its id, short name or name, a lead by name, a status by alias too. Null when the key or
// value is unknown: the token then stays text.
/** @param {{ isNot: boolean, key: string, raw: string, world: RuleWorld }} params @returns {Rule | null} */
export const parseToken = ({ isNot, key, raw, world }) => {
  const field = /** @type {RuleField | undefined} */ (TOKEN_FIELD[/** @type {keyof typeof TOKEN_FIELD} */ (key)]);
  const v = raw.replace(/^"|"$/g, "").toLowerCase();
  if (!field || !v) return null;
  const starts = (/** @type {unknown} */ s) => String(s).toLowerCase().startsWith(v);
  /** @type {string | null} */
  let value = null;
  switch (field) {
    case "status":
      value = STATUS_ALIAS[/** @type {keyof typeof STATUS_ALIAS} */ (v)] ?? [...STATUS_VALUES, CLOSED_STATUS].find(starts) ?? null;
      break;
    case "space":
      value = world.spaces.find((sp) => starts(sp.id) || starts(shortSpace(sp.name)) || starts(sp.name))?.id ?? null;
      break;
    case "lead":
      value = world.members.find((m) => !m.lead && starts(m.name))?.id ?? null;
      break;
    case "machine":
      value = THIS_MACHINE.includes(v) ? LOCAL_MACHINE : getMachines(world).find(starts) ?? null;
      break;
    default:
      value = null;
  }
  return value ? { field, op: isNot ? "not" : "is", value } : null;
};

// A finished token: a key, a colon and a value (quoted when it has spaces), at the start or after a
// space. Followed by a space while typing; on ↵ the last one counts too.
const TOKEN_SOURCE = String.raw`(^|\s)(-?)(is|space|lead|on):("[^"]+"|[^\s"]+)`;

// Finished tokens become rules (desk.js takeTokens): `isAll` (↵) takes the one at the end too.
// Unknown ones stay text. Returns the text left and the rules, with no rule twice.
/** @param {{ text: string, tokens: Rule[], isAll: boolean, world: RuleWorld }} params */
export const takeTokens = ({ text, tokens, isAll, world }) => {
  const re = new RegExp(`${TOKEN_SOURCE}${isAll ? String.raw`(?=\s|$)` : String.raw`(?=\s)`}`, "g");
  const out = [...tokens];
  let isChanged = false;
  const rest = text.replace(re, (whole, pre, neg, key, raw) => {
    const rule = parseToken({ isNot: neg === "-", key, raw, world });
    if (!rule) return whole;
    if (!out.some((t) => isSameRule(t, rule))) out.push(rule);
    isChanged = true;
    return pre;
  });
  return { text: isChanged ? rest.replace(/\s{2,}/g, " ").replace(/^\s+/, "") : text, tokens: out, isChanged };
};

// A typed token whose value is unknown stays text; say what its key takes (desk.js unknownToken).
// Null when the text holds no such token.
/** @param {{ query: string, world: RuleWorld }} params @returns {{ key: string, values: string[] } | null} */
export const getUnknownToken = ({ query, world }) => {
  const m = /(?:^|\s)-?(is|space|lead|on):\S*/.exec(query ?? "");
  if (!m) return null;
  const key = m[1];
  const field = TOKEN_FIELD[/** @type {keyof typeof TOKEN_FIELD} */ (key)];
  switch (field) {
    case "status":
      return { key, values: [...STATUS_VALUES, CLOSED_STATUS] };
    case "space":
      return { key, values: world.spaces.map((s) => shortSpace(s.name)) };
    case "lead":
      return { key, values: getLeads(world).map((a) => (/\s/.test(a.name) ? `"${a.name}"` : a.name)) };
    case "machine":
      return { key, values: getMachines(world) };
    default:
      throw new Error(`unknown token key ${key}`);
  }
};

// A chip clicked: is ↔ is not (desk.js data-tok-flip). A new list; the old one is not changed.
/** @param {{ tokens: Rule[], index: number }} params @returns {Rule[]} */
export const flipToken = ({ tokens, index }) => tokens.map((t, i) => (i === index ? { ...t, op: t.op === "not" ? "is" : "not" } : t));

// A rule from the picker joins the tokens unless the same field and value are there (desk.js addToken).
/** @param {{ tokens: Rule[], rule: Rule }} params @returns {Rule[]} */
export const addToken = ({ tokens, rule }) => (tokens.some((t) => isSameRule(t, rule)) ? tokens : [...tokens, rule]);

// The stored tokens as clean rules: anything not shaped like a rule drops out.
/** @param {unknown} raw @returns {Rule[]} */
export const readRules = (raw) => (Array.isArray(raw) ? raw : []).filter((r) => r && typeof r === "object"
  && Object.values(FIELD).includes(r.field) && (r.op === "is" || r.op === "not") && typeof r.value === "string" && r.value)
  .map((r) => ({ field: r.field, op: r.op, value: r.value }));

// ── The two-step picker (desk.js rulePicker, valueItems) ──

/**
 * A picker entry in model/menus.js's shape; `pre` draws a glyph, a space dot or the not-seen dot
 * in place of the icon.
 * @typedef {{ kind: "glyph", state: string, role?: "lead" | "agent" } | { kind: "spaceDot", hue: string | null } | { kind: "unseenDot" }} MenuPre
 */

// Step one: the field (desk.js rulePicker). Each item opens step two for its field. hasClosed: the
// search's funnel ends with Recently closed, which filters at once (`is:closed`).
/** @param {{ head?: string, hasClosed?: boolean }} [params] */
export const getRuleFieldItems = ({ head = "Filter by", hasClosed = false } = {}) => [
  { kind: "head", key: "h", label: head },
  { kind: "item", key: "status", label: "Status", icon: "inbox", kbd: "is:", isDisabled: false, isDanger: false, isChecked: null, action: { kind: "ruleField", field: "status" } },
  { kind: "item", key: "space", label: "Space", icon: "folder", kbd: "space:", isDisabled: false, isDanger: false, isChecked: null, action: { kind: "ruleField", field: "space" } },
  { kind: "item", key: "lead", label: "Lead", icon: "tree", kbd: "lead:", isDisabled: false, isDanger: false, isChecked: null, action: { kind: "ruleField", field: "lead" } },
  { kind: "item", key: "machine", label: "Machine", icon: "laptop", kbd: "on:", isDisabled: false, isDanger: false, isChecked: null, action: { kind: "ruleField", field: "machine" } },
  ...(hasClosed ? [{ kind: "item", key: "closed", label: RULE_COPY.closedTitle, icon: "restore", kbd: `is:${CLOSED_STATUS}`, isDisabled: false, isDanger: false,
    isChecked: null, action: { kind: "addFilter", rule: { field: "status", op: "is", value: CLOSED_STATUS } } }] : []),
];

// Step two: the field's values (desk.js valueItems), each with its token as the kbd hint.
// hues: space id → hue for the space dots; states: lead id → its glyph state.
/**
 * @param {{ field: string, world: RuleWorld & { spaces: (RuleSpace & { hue?: string | null })[] } }} params
 */
export const getRuleValueItems = ({ field, world }) => {
  const f = /** @type {RuleField} */ (field);
  /** @param {{ value: string, label: string, icon?: string, pre?: MenuPre | null }} p */
  const item = ({ value, label, icon = "right", pre = null }) => {
    /** @type {Rule} */
    const rule = { field: f, op: "is", value };
    return { kind: "item", key: `${f}-${value}`, label, icon, pre, kbd: tokenText({ rule, world }), isDisabled: false, isDanger: false, isChecked: null,
      action: { kind: "addFilter", rule } };
  };
  const name = FIELD[f] ?? field;
  const head = { kind: "head", key: "h", label: `${name.charAt(0).toUpperCase()}${name.slice(1)} is` };
  switch (f) {
    case "status":
      return [head, ...STATUS_VALUES.map((s) => item({
        value: s,
        label: s === "unseen" ? RULE_COPY.notSeenTitle : STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (s)],
        pre: s === "unseen" ? { kind: "unseenDot" } : { kind: "glyph", state: s },
      }))];
    case "space":
      return [head, ...world.spaces.map((sp) => item({ value: sp.id, label: sp.name, pre: { kind: "spaceDot", hue: sp.hue ?? null } }))];
    case "lead":
      return [head, ...getLeads(world).map((a) => item({ value: a.id, label: a.name, pre: { kind: "glyph", state: a.state, role: "lead" } }))];
    case "machine":
      return [head, ...getMachines(world).map((m) => item({
        value: m, label: m === LOCAL_MACHINE ? RULE_COPY.thisComputerTitle : m, icon: m === LOCAL_MACHINE ? "laptop" : "server",
      }))];
    default:
      return [];
  }
};

// ── Custom views (slice 2.8, 04 V1; desk.js claims, sectionOrder) ──

/**
 * A view's section: rules, when it has them, fill it by themselves.
 * @typedef {{ id: string, name: string, color: string, parentId: string | null, rules?: Rule[] }} ViewSection
 */

// A view's sections top to bottom as the sidebar and the editor show them: each one, then what is
// in it (desk.js sectionOrder). Sections whose parent is gone are not reached.
/** @param {{ sections: ViewSection[] }} view @returns {{ section: ViewSection, depth: number }[]} */
export const getSectionOrder = (view) => {
  /** @param {string | null} parentId @param {number} depth @param {Set<string>} seen @returns {{ section: ViewSection, depth: number }[]} */
  const walk = (parentId, depth, seen) => view.sections
    .filter((s) => (s.parentId ?? null) === parentId && !seen.has(s.id))
    .flatMap((section) => {
      seen.add(section.id);
      return [{ section, depth }, ...walk(section.id, depth + 1, seen)];
    });
  return walk(null, 0, new Set());
};

// Which section shows each team in a view (desk.js claims): a team you put in a section stays there;
// otherwise the first section, top to bottom, whose rules match any of its agents takes it. A team
// in no section is not in the result (Unsorted). membership: root id → section id (omnia.section.<view>).
/**
 * @param {{ view: { sections: ViewSection[] }, teams: { root: string, members: RuleMember[] }[], membership: Record<string, string>,
 *   world: RuleWorld, unseen?: ReadonlySet<string> | null }} params
 * @returns {Record<string, string>}
 */
export const getClaims = ({ view, teams, membership, world, unseen = null }) => {
  const order = getSectionOrder(view).map((x) => x.section);
  const known = new Set(order.map((s) => s.id));
  /** @type {Record<string, string>} */
  const out = {};
  for (const team of teams) {
    const kept = membership[team.root];
    if (kept && known.has(kept)) {
      out[team.root] = kept;
      continue;
    }
    const hit = order.find((s) => (s.rules?.length ?? 0) > 0 && team.members.some((member) => matches({ member, rules: s.rules ?? [], world, unseen })));
    if (hit) out[team.root] = hit.id;
  }
  return out;
};
