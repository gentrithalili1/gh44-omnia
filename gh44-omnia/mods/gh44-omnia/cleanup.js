// The Omnia panel's merged worktrees: the banner at the top of the GitHub list, the confirm dialog
// and the clean up it runs (`gh44-omnia.cleanup`). CleanupMethods is taken as Hub's own in main.js.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify, openOverlay, panes, run, setShared, shared, spaces, theme } from "herdr";
import { GUTTER, SPINNER_ICON, SPINNER_PERIOD_MS, icon, stop } from "./ui.js";
import { STORE, activeMachine, cache, cacheSet } from "./panel-data.js";
import { isWorktreeDirty, removeWorktree } from "./data.js";

// The merged worktrees the open Clean up dialog is about; its confirm runs `gh44-omnia.cleanup`.
let pendingCleanup = null;
// Merged worktree paths being removed right now: their rows show a spinner.
const removing = new Set();
// "thu-4696-fe-2-remove-ff_jobs" -> { key: "THU-4696", title: "fe 2 remove ff_jobs" }; else the folder name.
const worktreeName = (w) => {
  const folder = w.path.split("/").pop();
  const match = folder.match(/^([a-z]+-\d+)-?(.*)$/i);
  return match ? { key: match[1].toUpperCase(), title: match[2].replace(/-/g, " ") } : { key: folder, title: "" };
};
// "https://linear.app/orbit/issue/" from a loaded issue's URL.
const LINEAR_ISSUE_BASE = /^https:\/\/linear\.app\/[^/]+\/issue\//;
// A Linear issue's page by its key: the loaded issue's URL, else built from any loaded issue's
// workspace. null: no Linear list loaded yet.
/** @param {string} key @returns {string | null} */
const findLinearIssueUrl = (key) => {
  const issues = [...cache.entries()].filter(([k]) => k.startsWith("ln|")).flatMap(([, entry]) => entry.result?.items ?? []);
  const issue = issues.find((i) => i.identifier === key);
  if (issue?.url) return issue.url;
  const base = issues.map((i) => i.url?.match(LINEAR_ISSUE_BASE)?.[0]).find(Boolean);
  return base ? `${base}${key}` : null;
};

export class CleanupMethods {
  // Merged worktrees, at the top of the GitHub list: a banner with Clean up all and ✕, which expands
  // to one row per worktree with its own Remove. ✕ hides it until another worktree merges.
  cleanupNote() {
    const t = theme();
    // Alpha suffixes below need a 6-digit hex; every shipped theme has one for done.
    const done = t.done ?? t.accent;
    const merged = cache.get(`wt|${this.repoId}`)?.result.merged ?? [];
    const saved = shared(STORE.dismissedMerged);
    const dismissed = new Set(Array.isArray(saved) ? saved : []);
    if (merged.length === 0 || merged.every((w) => dismissed.has(w.path))) return [];
    const count = merged.length;
    const handleDismiss = (cx) => {
      // Only paths still merged are kept, so the list stays short.
      setShared(STORE.dismissedMerged, merged.map((w) => w.path));
      cx.notify();
    };
    const handleToggle = (cx) => { this.isMergedOpen = !this.isMergedOpen; cx.notify(); };
    const rose = t.blocked ?? t.accent;
    // Rows use the full width: the icon starts at the left edge, Remove ends at the right edge.
    const button = ({ id, label, variant, onClick }) => div().id(id).flex_none().w(88).h(24).flex().items_center().justify_center()
      .rounded(6).text_size(12).font_semibold().cursor_pointer()
      .when(variant === "primary", (el) => el.bg(done).text_color(t.solid_foreground ?? t.background).hover((s) => s.bg(done + "e6")))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
    // One 36px line, open or closed, so nothing moves on expand.
    const head = h_flex().id("wt-merged-head").h(36).px(10).gap(8).items_center().cursor_pointer()
      .tooltip(this.isMergedOpen ? "Hide the list" : "Show each worktree")
      .on_click((_e, cx) => handleToggle(cx))
      .child(svg(icon(this.isMergedOpen ? "chevron" : "chevron-right")).size(12).flex_none().text_color(done))
      .child(svg(icon("branch")).size(15).flex_none().text_color(done))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground)
        .child(`${count} worktree${count === 1 ? " is" : "s are"} merged`))
      .child(merged.some((w) => removing.has(w.path))
        ? h_flex().id("wt-merged-all").flex_none().w(88).h(24).gap(6).items_center().justify_center().rounded(6)
          .bg(done + "33").text_size(12).font_semibold().text_color(done)
          .child(svg(SPINNER_ICON).size(12).spin(SPINNER_PERIOD_MS)).child("Removing")
        : button({ id: "wt-merged-all", label: count === 1 ? "Clean up" : "Clean up all", variant: "primary", onClick: () => this.openCleanup(merged) }))
      .child(div().id("wt-merged-dismiss").flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Hide until another worktree merges")
        .on_click((_e, cx) => { cx.stop_propagation(); handleDismiss(cx); })
        .child(svg(icon("x")).size(13)));
    // A ref that opens its page; plain text when its URL isn't known.
    /** @param {{ id: string, text: string, url: string | null, tip: string, base: ReturnType<typeof div> }} params */
    const link = ({ id, text, url, tip, base }) => (url
      ? base.id(id).flex_none().cursor_pointer().hover((s) => s.text_color(t.accent)).tooltip(tip)
        .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(url); }).child(text)
      : base.flex_none().child(text));
    const row = (w) => {
      const { key, title } = worktreeName(w);
      return h_flex().id(`wt-merged-${w.path}`).h(34).px(10).gap(8).items_center().border_t(1).border_color(done + "40")
        .child(svg(icon("branch")).size(15).flex_none().text_color(t.dim))
        .child(h_flex().flex_1().min_w(0).gap(6).items_center().text_size(12.5)
          .child(link({ id: `wt-key-${w.path}`, text: key, url: findLinearIssueUrl(key), tip: "Open in Linear", base: div().font_semibold().text_color(t.foreground) }))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(title))
          .child(link({ id: `wt-pr-${w.path}`, text: `#${w.pr}`, url: w.prUrl ?? null, tip: "Open on GitHub", base: div().text_size(11.5).text_color(t.dim) })))
        // A red ✕ in the banner ✕'s column: removes this one worktree.
        .child(removing.has(w.path)
          ? div().id(`wt-remove-${w.path}`).flex_none().size(24).flex().items_center().justify_center().tooltip(`Removing ${key}…`)
            .child(svg(SPINNER_ICON).size(14).text_color(rose).spin(SPINNER_PERIOD_MS))
          : div().id(`wt-remove-${w.path}`).flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
            .bg(rose + "1f").text_color(rose).hover((s) => s.bg(rose + "40")).tooltip(`Remove ${key}`)
            .on_click((_e, cx) => { cx.stop_propagation(); this.openCleanup([w]); })
            .child(svg(icon("x")).size(13)));
    };
    return [v_flex().id("wt-merged").flex_none().mx(GUTTER - 4).mt(8).rounded(8).overflow_hidden()
      .bg(done + "1f").border(1).border_color(done + "59")
      .child(head)
      .when(Boolean(this.isMergedOpen), (el) => el.children(merged.map(row)))];
  }

  // The confirm dialog for removing some merged worktrees; its confirm runs `gh44-omnia.cleanup`.
  openCleanup(items) {
    pendingCleanup = { main: this.repoMain(), repoId: this.repoId, machine: activeMachine(), items };
    const names = items.map((w) => `${worktreeName(w).key} (PR #${w.pr})`).join(", ");
    openOverlay({
      mod: "confirm", kind: "dialog", width: 460, height: 230,
      props: {
        title: items.length === 1 ? `Remove ${worktreeName(items[0]).key}?` : `Clean up ${items.length} merged worktrees?`,
        detail: `${names}.\n\nCloses their spaces, removes the worktree${items.length === 1 ? "" : "s"} and deletes the local branch${items.length === 1 ? "" : "es"}. A worktree with uncommitted changes is skipped.`,
        command: { name: "gh44-omnia.cleanup" },
      },
    });
  }

  // Close each merged worktree's spaces, then remove the worktree and its branch.
  async runCleanup(cx) {
    const job = pendingCleanup;
    pendingCleanup = null;
    if (!job) return;
    const inside = (folder, path) => folder === path || folder?.startsWith(`${path}/`);
    const key = `wt|${job.repoId}`;
    // A removed worktree leaves the list at once; the refetch takes a few seconds.
    const drop = (path) => {
      const entry = cache.get(key);
      if (entry?.result.status !== "success") return;
      const keep = (w) => w.path !== path;
      cacheSet(key, { at: 0, result: { ...entry.result, items: entry.result.items.filter(keep), merged: entry.result.merged.filter(keep) } });
    };
    const removed = [];
    const skipped = [];
    // Each row shows a spinner until its worktree is removed or skipped.
    for (const w of job.items) removing.add(w.path);
    cx.notify();
    for (const w of job.items) {
      try {
        // A dirty worktree is skipped before its spaces close, so its agents keep running.
        if (await isWorktreeDirty({ path: w.path, machine: job.machine })) {
          skipped.push(worktreeName(w).key);
          continue;
        }
        const tabsInside = new Set(panes().filter((p) => inside(p.cwd, w.path)).map((p) => p.tab));
        for (const space of spaces().filter((sp) => inside(sp.folder, w.path) || (sp.tabs ?? []).some((tab) => tabsInside.has(tab.id)))) {
          run("space.close", { id: space.id, confirmed: true });
        }
        const result = await removeWorktree({ main: job.main, path: w.path, branch: w.branch, machine: job.machine });
        if (result.status === "removed") drop(w.path);
        (result.status === "removed" ? removed : skipped).push(worktreeName(w).key);
      } finally {
        removing.delete(w.path);
        cx.notify();
      }
    }
    notify({
      title: removed.length ? `Cleaned up ${removed.join(", ")}` : "Nothing cleaned up",
      body: skipped.length ? `Skipped (uncommitted changes): ${skipped.join(", ")}` : undefined,
      level: skipped.length ? "warning" : "success",
    });
    const entry = cache.get(key);
    if (entry) cacheSet(key, { ...entry, at: 0 });
    cx.notify();
  }
}
