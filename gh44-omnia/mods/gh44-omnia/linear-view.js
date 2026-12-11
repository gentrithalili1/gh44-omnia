// The Omnia panel's Linear tab: the tickets the filters pick, grouped by state, with the search,
// filters and a row per ticket. LinearViewMethods is taken as Hub's own in main.js.
import { v_flex } from "gpui-base";
import { setShared, spaces, theme } from "herdr";
import { GUTTER } from "./ui.js";
import { LINEAR_DEFAULTS, LINEAR_SCOPES, LINEAR_SORT_OPTIONS, PRIORITY_OPTIONS, UNASSIGNED, filterIssues, getProjectOptions, groupIssuesByState, toOptions } from "./filters.js";
import { STORE, cache, countPicked, getFilters, getRole, getRowSkills, isCollapsed, session, toRowAgent } from "./panel-data.js";
import { findAgentFor } from "./data.js";
import { getCaseLabel } from "./case-editor.js";
import { getCaseRun, getIssueStage, getLinearSituation, getTicketPullRequest } from "./settings.js";
import { getRowDetails, getTicketActions } from "./row-action.js";
import { getRunFor, openRowBox, runSkill } from "./commands.js";
import { openMenu } from "./menu-view.js";
import { openRowDetails } from "./row-details.js";
import { toGithubLink } from "./github-view.js";
import { toPullRequestUrl } from "./github.js";
import { ISSUE_LIMIT } from "./linear.js";

/** @typedef {import("./panel-data.js").IssueItem} IssueItem */

export const STAGE_STATUS = { backlog: "neutral", todo: "quiet", progress: "warning", review: "warning" };
const URGENT = 1;
const HIGH = 2;
/** @param {string} url */
const toLinearLink = (url) => ({ id: "linear", label: "Open in Linear", icon: "linear", url });

function startTicketSkill({ skill, menu }) {
  const { place, isBackground } = getRunFor({ tab: "linear", situation: menu.situation, skill, target: menu.target });
  if (openRowBox({ skill, target: menu.target, place, isBackground })) return;
  if (place === "ask") {
    openMenu({ ...menu, askSkill: skill });
    return;
  }
  void runSkill({ skill, target: menu.target, role: getRole(skill), isWorktree: place === "worktree", isBackground });
}

export class LinearViewMethods {
  // isOverview: a row on the Overview tab, which starts nothing in a new tab: its actions go to runIn,
  // the focused agent. rowId: Overview's own, the same while the ticket loads and once it has.
  /** @param {{ issue: IssueItem, showAssignee: boolean, isOverview?: boolean, runIn?: import("herdr").AgentInfo | null, rowId?: string }} params */
  issueEntry({ issue, showAssignee, isOverview = false, runIn = null, rowId = issue.id }) {
    const situation = getLinearSituation(issue);
    const rowSkills = getRowSkills();
    const pullRequest = getTicketPullRequest(issue);
    // The case's skills the ticket can run, a rule's pick first.
    const rowActions = getTicketActions({ skills: rowSkills, issue });
    const skill = rowActions.main;
    const stage = getIssueStage(issue);
    const branch = this.ticketBranch(issue);
    const space = spaces().find((sp) => sp.branch === branch);
    const worktree = this.worktreeFor(branch);
    const target = {
      ref: issue.identifier, prRef: issue.prUrl, label: issue.identifier, branch, folderName: issue.identifier, main: this.repoMain(), issue,
      ...(worktree ? { worktree } : {}), ...(space ? { space: space.id } : {}),
    };
    const agent = runIn ?? findAgentFor({ label: issue.identifier, branch });
    const skills = rowActions.suggested;
    const link = toLinearLink(issue.url);
    const menu = this.rowMenu({
      tab: "linear", situation, suggested: skills, target, links: [link], reason: rowActions.reason, agent, pullRequest, rowId, isInAgent: isOverview,
    });
    const runAt = skill && !isOverview ? getRunFor({ tab: "linear", situation, skill, target }) : { place: /** @type {const} */ ("here"), isBackground: false };
    // On Overview its agent runs it (a review skill on the ticket's PR, by the PR's own URL), else the case says where.
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    const start = ({ skill: s, cx }) => {
      if (!isOverview) {
        startTicketSkill({ skill: s, menu });
        return;
      }
      const prUrl = getRole(s) === "review" && issue.prUrl ? toPullRequestUrl(issue.prUrl) : null;
      if (runIn) this.sendSkillToAgent({ agent: runIn, skill: s, ref: prUrl ?? issue.identifier, cx });
    };
    const primary = this.primaryFor({
      agent, branch, skill, target, link, ...runAt, afterDone: getCaseRun({ skills: rowSkills, tab: "linear", situation }).afterDone, start, runsInAgent: Boolean(runIn),
    });
    const priority = PRIORITY_OPTIONS.find((p) => p.value === issue.priority);
    const isPressing = issue.priority === URGENT || issue.priority === HIGH;
    const holder = { tone: STAGE_STATUS[stage], icon: `state-${stage}`, tip: issue.state };
    const openDetails = () => {
      const details = getRowDetails({
        row: { kind: "issue", issue }, skills: rowSkills, menu: menu.sections, agent: toRowAgent(agent), worktree, repoMain: this.repoMain(), main: primary.skill,
      });
      openRowDetails({
        ...details, tab: "linear", listTab: menu.listTab, rowId, situation, holder, title: issue.title,
        links: [...details.links, ...(issue.prUrl ? [{ ...toGithubLink(issue.prUrl), entry: null }] : [])],
        refs: [issue.identifier, ...(issue.team ? [issue.team] : []), ...(details.owner ? [details.owner] : [])],
        caseLabel: getCaseLabel({ tab: "linear", situation }),
      });
    };
    const element = this.strip({
      id: rowId, title: issue.title, primary, holder, openDetails,
      meta: this.metaLine({
        id: isOverview ? `context-${issue.identifier}` : issue.identifier,
        refs: [
          { text: issue.identifier, url: issue.url, tip: "Open in Linear" },
          ...(issue.prUrl ? [{ text: `#${issue.prUrl.split("/").pop()}`, url: issue.prUrl, tip: "Open on GitHub" }] : []),
        ],
        facts: [
          // In its tone, as the details' Priority row names it.
          ...(isPressing && priority ? [priority.label] : []),
          ...(issue.project ? [issue.project] : []),
          ...(showAssignee ? [issue.assignee ?? UNASSIGNED] : []),
        ],
        labels: issue.labels, labelColors: issue.labelColors,
      }),
      menu,
    });
    return { id: rowId, url: issue.url, element, primary: primary.run, actions: skills, openDetails, start, caseTab: /** @type {const} */ ("linear") };
  }

  linearView() {
    const t = theme();
    const store = STORE.linear;
    const f = getFilters(store);
    // While a new filter loads, keep showing the last list.
    const fresh = cache.get(this.linearKey)?.result;
    if (fresh) this.lastLinear = fresh;
    const result = fresh ?? this.lastLinear ?? undefined;
    const items = result?.items ?? [];
    const search = this.linearSearch.value();
    const shown = filterIssues({ items, filters: f, search });
    const defs = [
      { title: "Team", field: "teams", isMulti: true, options: session.meta.teams },
      { title: "Project", field: "projects", isMulti: true, options: getProjectOptions({ projects: session.meta.projects, teams: f.teams }) },
      { title: "Status", field: "statuses", isMulti: true, options: toOptions([...items.map((i) => i.state), ...f.statuses]) },
      { title: "Priority", field: "priorities", isMulti: true, options: PRIORITY_OPTIONS },
      { title: "Label", field: "labels", isMulti: true, options: toOptions([...items.flatMap((i) => i.labels), ...f.labels]) },
      ...(f.mine ? [] : [{ title: "Assignee", field: "assignees", isMulti: true, options: [{ value: UNASSIGNED, label: UNASSIGNED }, ...toOptions(items.map((i) => i.assignee))] }]),
      { title: "Sort", field: "sort", isMulti: false, options: LINEAR_SORT_OPTIONS },
    ];
    const handleClear = () => { this.linearSearch.set_value(""); setShared(store, { ...LINEAR_DEFAULTS, mine: f.mine }); };
    const state = this.listState({
      source: result, label: "Linear", shownCount: shown.length, onClear: handleClear,
      hasFilters: defs.some((def) => countPicked({ store, def }) > 0) || search.trim() !== "",
    });
    // Notes, headers and rows side by side, so a row's child index is known for scrolling.
    const notes = this.skillsBanner("linear");
    const elements = [...notes];
    const selectable = [];
    this.followShownTab({ tab: "linear", items: shown, label: (issue) => issue.identifier });
    for (const group of groupIssuesByState(shown, f.sort)) {
      const headerId = `ln-${group.state}`;
      elements.push(this.listHeader({ id: headerId, label: group.state, count: group.items.length }));
      if (isCollapsed(headerId)) continue;
      for (const issue of group.items) {
        const entry = this.issueEntry({ issue, showAssignee: !f.mine });
        selectable.push({ ...entry, index: elements.length });
        elements.push(entry.element);
      }
    }
    this.visible.linear = selectable;
    this.scrollToFollowed({ tab: "linear", rows: selectable });
    if (result?.isCapped) elements.push(this.note({ id: "ln-cap", text: `Showing the ${ISSUE_LIMIT} most recently updated. Narrow the filters to see more.` }));
    return v_flex().flex_1().min_h(0)
      .child(v_flex().px(GUTTER - 4).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.searchRow({ store, scopeDef: { title: "Show", field: "mine", isMulti: false, options: LINEAR_SCOPES }, state: this.linearSearch, defs })))
      .child(this.list({ id: "ln-list", state, notes, entries: elements }));
  }
}
