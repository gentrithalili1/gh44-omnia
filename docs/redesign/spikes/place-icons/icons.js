// Candidate icons on Desk's 16 grid. Stroke icons are 1.5 with round caps, as ui/icons/.
const line = (body) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const solid = (body) => `<svg viewBox="0 0 16 16" fill="currentColor">${body}</svg>`;

const FOLDER = "M1.5 4.25c0-.97.78-1.75 1.75-1.75h2.8c.5 0 .98.21 1.31.59L8.4 4.25h4.35c.97 0 1.75.78 1.75 1.75v5.75c0 .97-.78 1.75-1.75 1.75h-9.5c-.97 0-1.75-.78-1.75-1.75z";
const NEST_FRONT = "M5 2.5h3l1.2 1.5H14v6H5z";
const NEST_BACK = "M2 5.5v7.5h9";
const FOLDER_LINE = "M2 4.5h4l1.2 1.5H14v6.5H2z";

export const KINDS = [
  { id: "machine", name: "Machine", options: [
    { id: "laptop", name: "Laptop (now)", svg: line('<path d="M3.5 4h9v6.5h-9z"/><path d="M2 12.5h12"/>') },
    { id: "laptop-solid", name: "Laptop, screen on", svg: line('<path d="M3.5 4h9v6.5h-9z" fill="currentColor" fill-opacity=".35"/><path d="M2 12.5h12"/>') },
    { id: "monitor", name: "Monitor", svg: line('<rect x="2" y="2.75" width="12" height="8" rx="1"/><path d="M8 10.75v2.5M5.5 13.25h5"/>') },
  ] },
  { id: "space", name: "Space", isHued: true, options: [
    { id: "folder", name: "Solid folder", svg: solid(`<path d="${FOLDER}"/>`) },
    { id: "split", name: "Split folder", svg: solid('<path d="M1.5 6V4.25c0-.97.78-1.75 1.75-1.75h2.8c.5 0 .98.21 1.31.59L8.4 4.25h4.35c.97 0 1.75.78 1.75 1.75z"/><path d="M1.5 7.5h13v4.25c0 .97-.78 1.75-1.75 1.75h-9.5c-.97 0-1.75-.78-1.75-1.75z"/>') },
    { id: "two-tone", name: "Two-tone folder", svg: solid(`<path d="${FOLDER}" opacity=".5"/><path d="M1.5 7h13v4.75c0 .97-.78 1.75-1.75 1.75h-9.5c-.97 0-1.75-.78-1.75-1.75z"/>`) },
    { id: "tint", name: "Outlined, tinted", svg: line(`<path d="${FOLDER_LINE}" fill="currentColor" fill-opacity=".3"/>`) },
    { id: "layers", name: "Layers", svg: line('<path d="M8 2.25 13.75 5.5 8 8.75 2.25 5.5z" fill="currentColor"/><path d="M2.25 9.5 8 12.75l5.75-3.25"/>') },
    { id: "square", name: "Square (now)", svg: solid('<rect x="1" y="1" width="14" height="14" rx="3.5"/>') },
  ] },
  { id: "main", name: "Main checkout", options: [
    { id: "nest-solid", name: "Nested, front solid", svg: line(`<path d="${NEST_FRONT}" fill="currentColor"/><path d="${NEST_BACK}"/>`) },
    { id: "trunk-box", name: "Box on the trunk", svg: line('<path d="M8 1.75V5M8 11v3.25"/><rect x="5" y="5" width="6" height="6" rx="1" fill="currentColor"/>') },
    { id: "folder-dot", name: "Folder with a commit", svg: line(`<path d="${FOLDER_LINE}"/><circle cx="8" cy="9.25" r="1.5" fill="currentColor" stroke="none"/>`) },
    { id: "tree", name: "Tree", svg: line('<circle cx="8" cy="5.75" r="3.75"/><path d="M8 6.5V14M5.5 14h5"/>') },
    { id: "same", name: "Same as worktree", isSame: true },
    { id: "folder-line", name: "Folder (now)", svg: line(`<path d="${FOLDER_LINE}"/>`) },
  ] },
  { id: "worktree", name: "Worktree", options: [
    { id: "nest", name: "Nested folder (now)", svg: line(`<path d="${NEST_FRONT}"/><path d="${NEST_BACK}"/>`) },
    { id: "branch-box", name: "Box on a branch", svg: line('<path d="M4 2v12M4 11.5c0-2 1.2-3.25 3.75-3.25"/><rect x="8.5" y="5.5" width="5.5" height="5.5" rx="1"/>') },
    { id: "folder-fork", name: "Folder with a fork", svg: line('<path d="M6.75 12.5H2v-8h4l1.2 1.5H14v.5"/><path d="M9.75 8.75V14M9.75 12.25c2.5 0 4-.75 4-3"/>') },
    { id: "sprout", name: "Sprout", svg: line('<path d="M8 14V8.5M5.5 14h5M8 8.5C8 6 6.25 4.5 3 4.5 3 7 4.75 8.5 8 8.5zM8 7c0-2.75 1.75-4.5 5-4.5C13 5.25 11.25 7 8 7z"/>') },
  ] },
  { id: "branch", name: "Branch", options: [
    { id: "fork", name: "Fork (now)", svg: line('<circle cx="5" cy="3.8" r="1.4"/><circle cx="5" cy="12.2" r="1.4"/><circle cx="11" cy="5.2" r="1.4"/><path d="M5 5.2v5.6M11 6.6c0 3-6 1.8-6 4.2"/>') },
    { id: "elbow", name: "Trunk and tip", svg: line('<path d="M4 2v12M4 11.5c0-2 1.2-3.25 3.75-3.25h.75"/><circle cx="11" cy="8.25" r="2.25"/>') },
    { id: "solid-tip", name: "Fork, solid tip", svg: line('<path d="M4.5 2.5v11M4.5 10.5c0-3 6.5-1.5 6.5-4.5"/><circle cx="11" cy="4" r="2.25" fill="currentColor" stroke="none"/>') },
  ] },
];

export const SERVER = line('<rect x="3" y="2.5" width="10" height="4.5" rx="1"/><rect x="3" y="9" width="10" height="4.5" rx="1"/><path d="M5.5 4.8h.01M5.5 11.2h.01"/>');
export const PLUS = line('<path d="M8 3v10M3 8h10"/>');
export const TRASH = line('<path d="M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.5 9h6l.5-9"/>');

export const SETS = [
  { id: "folders", name: "Folders", why: "Your idea. Colored folder for a space, nested folder for a worktree; main is the solid one.", pick: { machine: "laptop", space: "split", main: "nest-solid", worktree: "nest", branch: "fork" } },
  { id: "graph", name: "Git graph", why: "Folders stop at spaces. Below, a box is a folder on disk and a circle is only a branch.", pick: { machine: "laptop", space: "folder", main: "trunk-box", worktree: "branch-box", branch: "elbow" } },
  { id: "marked", name: "Marked folders", why: "Every checkout is a folder; the mark inside says main or forked.", pick: { machine: "laptop", space: "two-tone", main: "folder-dot", worktree: "folder-fork", branch: "fork" } },
  { id: "garden", name: "Tree and sprout", why: "The word worktree, drawn. Main is the tree, each worktree a sprout.", pick: { machine: "laptop-solid", space: "folder", main: "tree", worktree: "sprout", branch: "solid-tip" } },
  { id: "layers", name: "Layers", why: "A space is a stack of checkouts, so no folder is left to confuse with one.", pick: { machine: "monitor", space: "layers", main: "nest-solid", worktree: "nest", branch: "solid-tip" } },
  { id: "now", name: "Now", why: "For comparison.", pick: { machine: "laptop", space: "square", main: "folder-line", worktree: "nest", branch: "fork" } },
];
