// The Omnia panel's GitHub tab: the focused repo's PRs, grouped, with the search, filters and a
// row per PR. GithubViewMethods is taken as Hub's own in main.js.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify, setShared, theme } from "herdr";
import {
  CI_OPTIONS, GITHUB_DEFAULTS, GITHUB_SCOPES, NO_ASSIGNEE, REVIEW_OPTIONS, SORT_OPTIONS, filterPullRequests, getTeamOptions, getUserOptions, groupPullRequests, isAlreadyReviewed,
  isGithubQuery, isMyPullRequest, isReviewScope, toOptions,
} from "./filters.js";
import { GUTTER, icon } from "./ui.js";
import { OPEN_ENTRY, getCaseRun, getGithubSituation, isLinkEntry } from "./settings.js";
import {
  STORE, cache, countPicked, getFilters, getActiveRepo, getPanelSettings, getRole, getRowSkills, getSpaceRepos, isCollapsed, orgTeams, repoLabels, repoNames, repoUsers, session, setRepoPick, toRowAgent,
} from "./panel-data.js";
import { findAgentFor, nudgeReviewers } from "./data.js";
import { formatNames, getPullRequestActions, getPullRequestFacts, getPullRequestLinks, getRowDetails } from "./row-action.js";
import { getCaseLabel } from "./case-editor.js";
import { GITHUB_URL, getPullRequestRepo } from "./github.js";
import { getRunFor, openRowBox, runSkill } from "./commands.js";
import { openRowDetails } from "./row-details.js";
import { openMenu, pressMenuButton } from "./menu-view.js";
import { iconButton } from "./controls.js";

/** @typedef {import("./panel-data.js").PullRequestItem} PullRequestItem */

// A PR strip's holder glyph, per group (filters.js PULL_REQUEST_GROUPS).
/** @type {Record<string, string>} */
export const PR_GROUP_GLYPH = { fix: "x", merge: "check", approve: "check", replied: "alert", rereview: "refresh", review: "state-review", waiting: "state-progress", reviewed: "check", draft: "state-backlog" };
const PULL_NUMBER = /\/pull\/(\d+)/;
// A repo's own name, without its owner: "storefront" for orbit-labs/storefront.
/** @param {string} repo */
const toRepoName = (repo) => repo.split("/").pop() ?? repo;
// copyId: a PR's "#123", for the menu's Copy ID; null for any other page.
/** @param {string} url */
export const toGithubLink = (url) => {
  const number = url.match(PULL_NUMBER)?.[1];
  return { id: "github", label: "Open on GitHub", icon: "github", url, copyId: number ? `#${number}` : null };
};

// Why a nudge failed, for its toast.
/** @param {{ reason: import("./github.js").NudgeFailure, detail: string }} params */
const getNudgeFailureText = ({ reason, detail }) => {
  switch (reason) {
    case "notPullRequest": return `Not a GitHub PR: ${detail}`;
    case "auth": return "gh is not logged in: run gh auth login";
    case "failed": return detail.split("\n")[0];
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// Asks my PR's pending reviewers again, then says so in a toast.
/** @param {{ url: string, number: number, requestedUsers: string[] }} pr */
async function nudgePullRequest(pr) {
  const reviewers = pr.requestedUsers;
  const r = await nudgeReviewers({ pr, reviewers });
  if (r.status === "success") {
    notify({ title: `Asked ${formatNames(reviewers)} again`, level: "success" });
    return;
  }
  notify({ title: `Could not nudge the reviewers of #${pr.number}`, body: getNudgeFailureText({ reason: r.reason, detail: r.detail }), level: "warning" });
}

export class GithubViewMethods {
  // isOverview: a row on the Overview tab, which starts nothing in a new tab: its actions go to runIn,
  // the focused agent. rowId: Overview's own, the same while the PR loads and once it has.
  /**
   * @param {{ pr: PullRequestItem, group: { id: import("./row-action.js").PullRequestGroupId, label: string, tone: string },
   *   isOverview?: boolean, runIn?: import("herdr").AgentInfo | null, rowId?: string }} params
   */
  pullRequestEntry({ pr, group, isOverview = false, runIn = null, rowId = pr.id }) {
    const skills = getRowSkills();
    const situation = getGithubSituation({ pr, login: session.login });
    const entryLinks = getPullRequestLinks({ pr, login: session.login });
    // The case's actions the row can run, a rule's pick first.
    const rowActions = getPullRequestActions({ skills, pr, login: session.login, links: entryLinks });
    const skill = rowActions.main;
    const actions = rowActions.suggested;
    // prBranch: only for the New agent box (openRowBox), so worktree starts stay as they are.
    const target = { ref: pr.url, label: `#${pr.number}`, folder: this.folder, prBranch: pr.branch };
    const agent = runIn ?? findAgentFor({ label: target.label, branch: pr.branch });
    // A link entry opens its page or nudges. Ready to merge: merging happens on GitHub. Else the case
    // says where (reviews: a background tab, so several can start in a row), or its agent runs it.
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    const start = ({ skill: s, cx }) => {
      if (isLinkEntry(s)) {
        const entryLink = entryLinks.find((l) => l.entry === s);
        if (entryLink?.url) cx.open_url(entryLink.url);
        else if (entryLink) void nudgePullRequest(pr);
        return;
      }
      if (isOverview) {
        if (runIn) this.sendSkillToAgent({ agent: runIn, skill: s, ref: pr.url, cx });
        return;
      }
      const { place, isBackground } = getRunFor({ tab: "github", situation, skill: s, target });
      if (openRowBox({ skill: s, target, place, isBackground })) return;
      void runSkill({ skill: s, target, role: getRole(s), isWorktree: place === "worktree", isBackground });
    };
    // A reply to me: the row's Open goes to it, not the PR's top.
    const openUrl = entryLinks.find((l) => l.entry === OPEN_ENTRY)?.url ?? pr.url;
    const runAt = skill && !isLinkEntry(skill) && !isOverview ? getRunFor({ tab: "github", situation, skill, target }) : { place: /** @type {const} */ ("here"), isBackground: !isOverview };
    const primary = this.primaryFor({
      agent, branch: pr.branch, skill, target, link: toGithubLink(openUrl), ...runAt, isMergeReady: group.id === "merge",
      afterDone: getCaseRun({ skills, tab: "github", situation }).afterDone, links: entryLinks, start, runsInAgent: Boolean(runIn),
    });
    const holder = { tone: group.tone, icon: PR_GROUP_GLYPH[group.id] ?? "github", tip: group.label };
    // Under its group's header the tip would only repeat it; Overview has no headers.
    const stripHolder = isOverview ? holder : { ...holder, tip: null };
    const menu = this.rowMenu({
      tab: "github", situation, suggested: actions, target, links: [toGithubLink(pr.url)], entryLinks, reason: rowActions.reason, agent, rowId,
      pullRequest: isMyPullRequest({ pr, login: session.login }) ? "mine" : "others", isInAgent: isOverview,
    });
    const openDetails = () => {
      const details = getRowDetails({
        row: { kind: "pullRequest", pr, groupId: group.id, login: session.login }, skills, menu: menu.sections, agent: toRowAgent(agent),
        worktree: this.worktreeFor(pr.branch), repoMain: this.repoMain(), main: primary.skill,
      });
      // An Overview PR can be another repo's: its URL names it.
      const repo = isOverview ? getPullRequestRepo(pr.url) : repoNames.get(this.repoId);
      openRowDetails({
        ...details, tab: "github", listTab: menu.listTab, rowId, situation, holder, title: pr.title,
        refs: [`#${pr.number}`, ...(repo ? [repo] : []), ...(details.owner ? [details.owner] : [])],
        caseLabel: getCaseLabel({ tab: "github", situation }),
      });
    };
    const element = this.strip({
      // Overview has no Drafts group header, so its draft rows keep the dimmed title.
      id: rowId, title: pr.title, isTitleDim: isOverview && pr.isDraft, primary, holder: stripHolder, menu, openDetails,
      meta: this.metaLine({
        // Overview's rows measure their own width, and its PRs may come from several repos.
        id: isOverview ? `context-${pr.url}` : `pr-${pr.number}`,
        refs: [{ text: `#${pr.number}`, url: pr.url, tip: pr.branch ? `Open on GitHub · ${pr.branch}` : "Open on GitHub" }],
        facts: getPullRequestFacts({ pr, groupId: group.id, login: session.login }),
        labels: pr.labels, labelColors: pr.labelColors,
        author: pr.author ? { login: pr.author, tip: this.personName(pr.author) } : null,
      }),
    });
    return {
      id: rowId, url: pr.url, element, primary: primary.run, actions, openDetails, start, caseTab: /** @type {const} */ ("github"),
    };
  }

  // The open spaces' repos, by name, for the repo picker. Following the active space, its repo is ""
  // (no pick), so picking it goes back to following.
  repoOptions() {
    const isFollowing = getPanelSettings().shouldFollowSpace;
    const activeId = getActiveRepo()?.repoId ?? null;
    const options = getSpaceRepos().map((r) => ({ value: r.repoId === activeId && isFollowing ? "" : r.folder, label: toRepoName(r.name), repoId: r.repoId }));
    // A picked repo whose spaces are all closed stays listed while it shows.
    const shown = repoNames.get(this.repoId);
    if (shown && this.folder && !options.some((o) => o.repoId === this.repoId)) options.unshift({ value: this.folder, label: toRepoName(shown), repoId: this.repoId });
    return options;
  }

  // The repo picker: under the repo bar, or centered when opened from the command palette.
  /** @param {{ isCentered?: boolean }} [params] */
  openRepoPicker({ isCentered = false } = {}) {
    const options = this.repoOptions();
    const value = options.find((o) => o.repoId === this.repoId)?.value ?? "";
    setShared(STORE.repoPick, { value });
    openMenu({ store: STORE.repoPick, groups: [{ title: "Repo", field: "value", isMulti: false, isPlain: true, options }], align: "left", isCentered });
  }

  // The shown repo above the list: its picker, a way back to the active space's repo, and GitHub links.
  /** @param {string} repo */
  repoBar(repo) {
    const t = theme();
    const active = getActiveRepo();
    const isOnActive = !active || active.repoId === this.repoId;
    const handleBack = () => setRepoPick(getPanelSettings().shouldFollowSpace || !active ? null : active.folder);
    const picker = h_flex().id("repo-pick").min_w(0).h(26).pl(6).pr(4).gap(6).items_center().rounded(6).cursor_pointer()
      .role("button").accessibility_label(`Repo: ${repo}. Switch repo`).tooltip("Switch repo")
      .text_size(13).font_medium().text_color(t.foreground).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", pressMenuButton).on_click((_e, cx) => { cx.stop_propagation(); this.openRepoPicker(); })
      .child(svg(icon("github")).size(14).flex_none().text_color(t.muted))
      .child(div().min_w(0).truncate().child(repo))
      .child(svg(icon("chevron")).size(11).flex_none().text_color(t.dim));
    return h_flex().px(GUTTER - 8).pt(8).pb(2).gap(4).items_center()
      .child(picker)
      .child(div().flex_1())
      .when(!isOnActive, (el) => el.child(h_flex().id("repo-back").flex_none().h(22).px(6).gap(4).items_center().rounded(6).cursor_pointer()
        .text_size(11).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Show the PRs of the active space's repo")
        .on_click((_e, cx) => { cx.stop_propagation(); handleBack(); cx.notify(); })
        .child(svg(icon("chevron-left")).size(11).flex_none())
        .child(div().truncate().child(`Back to ${toRepoName(active?.name ?? "")}`))))
      .child(iconButton({ id: "repo-open", tip: "Open on GitHub", iconName: "link", onClick: (cx) => cx.open_url(`${GITHUB_URL}/${repo}`) }))
      .child(iconButton({ id: "repo-pulls", tip: "Pull requests on GitHub", iconName: "state-review", onClick: (cx) => cx.open_url(`${GITHUB_URL}/${repo}/pulls`) }));
  }

  githubView() {
    const t = theme();
    const store = this.githubStore();
    const f = getFilters(store);
    // While a new search or filter loads, keep showing the last list of this repo.
    const fresh = cache.get(this.githubKey)?.result;
    if (fresh) this.lastGithub = { repoId: this.repoId, result: fresh };
    const result = fresh ?? (this.lastGithub && this.lastGithub.repoId === this.repoId ? this.lastGithub.result : undefined);
    const items = result?.items ?? [];
    const search = this.githubSearch.value();
    const isPasted = isGithubQuery(this.committedSearch);
    const shown = filterPullRequests({ items, filters: f, login: session.login, isShowingReviewed: this.isShowingReviewed, search: this.committedSearch });
    const org = repoNames.get(this.repoId)?.split("/")[0];
    const teamOptions = getTeamOptions({ teams: orgTeams.get(org ?? "") ?? [], picked: f.teams });
    const reviewedCount = isReviewScope(f.scope) && !isPasted ? items.filter((pr) => isAlreadyReviewed({ pr, login: session.login })).length : 0;
    const defs = [
      { title: "Author", field: "authors", isMulti: true, options: getUserOptions({ users: repoUsers.get(this.repoId) ?? [], logins: [...items.map((p) => p.author), ...f.authors] }) },
      { title: "Label", field: "labels", isMulti: true, options: toOptions([...(repoLabels.get(this.repoId) ?? []), ...f.labels]) },
      { title: "Team", field: "teams", isMulti: true, options: teamOptions },
      { title: "Reviews", field: "reviews", isMulti: false, options: REVIEW_OPTIONS },
      {
        title: "Assignee", field: "assignees", isMulti: true,
        options: [
          { value: NO_ASSIGNEE, label: "Assigned to nobody" },
          ...getUserOptions({ users: repoUsers.get(this.repoId) ?? [], logins: [...items.flatMap((p) => p.assignees), ...f.assignees.filter((a) => a !== NO_ASSIGNEE)] }),
        ],
      },
      { title: "CI", field: "checks", isMulti: false, options: CI_OPTIONS },
      { title: "Sort", field: "sort", isMulti: false, options: SORT_OPTIONS },
    ];
    const handleClear = () => { this.githubSearch.set_value(""); setShared(store, { ...GITHUB_DEFAULTS, scope: f.scope }); };
    const state = this.listState({
      source: result, label: "GitHub", shownCount: shown.length, onClear: handleClear,
      hasFilters: defs.some((def) => countPicked({ store, def }) > 0) || search.trim() !== "",
    });
    // Notes, headers and rows side by side, so a row's child index is known for scrolling.
    const notes = [
      ...this.skillsBanner("github"),
      ...this.cleanupNote(),
      ...(isPasted ? [this.note({ id: "gh-pasted", text: "Running your GitHub query as is. Show and Filters are off until you clear it." })] : []),
    ];
    const elements = [...notes];
    const selectable = [];
    this.followShownTab({ tab: "github", items: shown, label: (pr) => `#${pr.number}` });
    for (const group of groupPullRequests({ items: shown, login: session.login })) {
      const headerId = `pr-${group.id}`;
      elements.push(this.listHeader({ id: headerId, label: group.label, count: group.items.length }));
      if (isCollapsed(headerId)) continue;
      for (const pr of group.items) {
        const entry = this.pullRequestEntry({ pr, group });
        selectable.push({ ...entry, index: elements.length });
        elements.push(entry.element);
      }
    }
    this.visible.github = selectable;
    this.scrollToFollowed({ tab: "github", rows: selectable });
    const repo = repoNames.get(this.repoId);
    const footer = [
      ...(reviewedCount > 0 ? [this.note({
        id: "gh-reviewed",
        text: this.isShowingReviewed ? `Showing ${reviewedCount} you already reviewed.` : `${reviewedCount} you already reviewed hidden.`,
        action: { label: this.isShowingReviewed ? "Hide" : "Show", onClick: (cx) => { this.isShowingReviewed = !this.isShowingReviewed; cx.notify(); } },
      })] : []),
      ...(result?.status === "success" && result.hasMore ? [this.loadMoreFooter({ shown: items.length, total: result.total })] : []),
    ];
    return v_flex().flex_1().min_h(0)
      .child(v_flex().px(GUTTER - 4).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.searchRow({ store, scopeDef: { title: "Show", field: "scope", isMulti: false, options: GITHUB_SCOPES }, state: this.githubSearch, defs })))
      .when(Boolean(repo), (el) => el.child(this.repoBar(repo)))
      .child(this.list({ id: "gh-list", state, notes, entries: [...elements, ...footer] }));
  }
}
