# Sourced by Omnia's agent scripts (omnia-child, omnia-work): the PATH, the repos folder and
# worktrees, the same way the Omnia panel makes them (mods/gh44-omnia/actions.js).

# Herdr runs mods' commands with a short PATH.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
OMNIA_APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
# Omnia's New agent settings: { "reposFolder": "~/Programming" } (⚙ › General, or setup.sh).
OMNIA_NEW_AGENT_FILE="$OMNIA_APP_HOME/hub/new-agent.json"
OMNIA_DEFAULT_WORKTREES="~/.herdr/worktrees"
OMNIA_CLAUDE=(claude --permission-mode auto)

# The longest report omnia-report takes and omnia-alert sends, in characters.
OMNIA_REPORT_MAX=900

# brief_file <name>: a brief in mods/gh44-agents, beside this checkout's bin, else in Herdr's mods.
brief_file() {
  local dir
  for dir in "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../mods" "$OMNIA_APP_HOME/mods"; do
    if [ -f "$dir/gh44-agents/$1" ]; then (cd "$dir/gh44-agents" && printf '%s/%s\n' "$PWD" "$1"); return 0; fi
  done
  return 1
}

fail() { printf '%s: %s\n' "$(basename "$0")" "$*" >&2; exit 1; }

print_help() { sed -n '2,/^[^#]/{/^#/s/^# \{0,1\}//p;}' "$0"; }
case "${1:-}" in -h | --help) print_help; exit 0 ;; esac

# need_value "$@": the option in $1 has a value in $2.
need_value() { [ $# -ge 2 ] || fail "$1 takes a value"; }

expand_home() {
  case $1 in
    "~") printf '%s\n' "$HOME" ;;
    "~/"*) printf '%s\n' "$HOME/${1#"~/"}" ;;
    *) printf '%s\n' "$1" ;;
  esac
}

# The folder that holds your repos. Nothing when it is not set.
repos_folder() {
  local folder
  folder=$(jq -r '.reposFolder // empty' "$OMNIA_NEW_AGENT_FILE" 2> /dev/null || true)
  [ -n "$folder" ] && expand_home "$folder"
  return 0
}

# The repos in the repos folder, one path per line relative to it: its folders with a .git, 1 to 3 deep.
list_repo_paths() {
  local root path
  root=$(repos_folder)
  root=${root%/}
  [ -d "$root" ] || return 0
  find "$root" -mindepth 2 -maxdepth 4 -name .git -prune 2> /dev/null | while IFS= read -r path; do
    path=${path%/.git}
    printf '%s\n' "${path#"$root"/}"
  done | sort -u
}

# A folder's main checkout; fails when the folder is not in a git repo.
main_checkout() {
  local dir
  dir=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2> /dev/null) || return 1
  dirname "$dir"
}

# fast_forward <main checkout> <branch>: moves a local branch up to origin/<branch> when that is a
# fast-forward; a branch that has diverged is kept as is, said on stderr.
fast_forward() {
  local main=$1 branch=$2 remote="refs/remotes/origin/$2"
  git -C "$main" show-ref -q --verify "$remote" || return 0
  if git -C "$main" merge-base --is-ancestor "refs/heads/$branch" "$remote"; then
    git -C "$main" update-ref "refs/heads/$branch" "$remote" >&2 \
      || printf 'Could not fast-forward %s from origin: kept as is\n' "$branch" >&2
  elif ! git -C "$main" merge-base --is-ancestor "$remote" "refs/heads/$branch"; then
    printf '%s has diverged from origin/%s: kept as is, not fast-forwarded\n' "$branch" "$branch" >&2
  fi
  return 0
}

# A repo's main checkout from a folder, a path relative to the repos folder, or a repo name in it
# (1 to 3 deep). A name two repos share is refused, said on stderr: give its relative path.
repo_dir() {
  local root folder found=()
  if [ -d "$1" ]; then main_checkout "$1"; return; fi
  root=$(repos_folder)
  [ -n "$root" ] || return 1
  if [ -e "$root/$1/.git" ]; then printf '%s\n' "$root/$1"; return 0; fi
  for folder in "$root"/*/"$1" "$root"/*/*/"$1"; do
    [ -e "$folder/.git" ] && found+=("$folder")
  done
  [ "${#found[@]}" -gt 0 ] || return 1
  if [ "${#found[@]}" -gt 1 ]; then
    printf '%s is in several groups (%s): give its path in the repos folder\n' "$1" "${found[*]#"$root"/}" >&2
    return 1
  fi
  printf '%s\n' "${found[0]}"
}

# Herdr's worktrees folder: settings.json worktrees.directory, else ~/.herdr/worktrees.
worktrees_root() {
  local folder
  folder=$(jq -r '.worktrees.directory // empty' "$OMNIA_APP_HOME/settings.json" 2> /dev/null || true)
  expand_home "${folder:-$OMNIA_DEFAULT_WORKTREES}"
}

slug() { printf '%s' "$1" | sed -E 's/[^A-Za-z0-9._-]+/-/g; s/^-+|-+$//g'; }

# start_commit <main checkout> <ref>: the commit <ref> names. Read in the current folder when it is a
# worktree of the same repo, so HEAD is the caller's; a branch only on origin is found too.
start_commit() {
  local main=$1 ref=$2 dir=$1
  [ "$(main_checkout "$PWD" || true)" = "$(main_checkout "$main")" ] && dir=$PWD
  git -C "$dir" rev-parse -q --verify "$ref^{commit}" 2> /dev/null \
    || git -C "$dir" rev-parse -q --verify "refs/remotes/origin/$ref^{commit}" 2> /dev/null
}

# make_worktree <main checkout> <branch> [<from>]: prints the worktree's folder. A branch checked out
# already is reused as is. A local branch is fast-forwarded from origin when it can be. A new branch starts from the fresh remote default branch; a branch on
# origin is tracked. A folder left over from a removed worktree is skipped, never deleted.
# With <from> the branch must be new, and starts from that ref.
make_worktree() {
  local main=$1 branch=$2 from=${3:-} existing base folder try n=2
  existing=$(git -C "$main" worktree list --porcelain \
    | awk -v ref="refs/heads/$branch" '/^worktree /{ w = substr($0, 10) } $0 == "branch " ref { print w; exit }')
  if [ -n "$existing" ] && [ -z "$from" ]; then printf '%s\n' "$existing"; return 0; fi
  git -C "$main" fetch -q origin >&2 || printf 'Could not fetch origin: starting from the last fetched main\n' >&2
  base=$(git -C "$main" symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)
  if [ -n "$from" ]; then
    if git -C "$main" show-ref -q --verify "refs/heads/$branch" || git -C "$main" show-ref -q --verify "refs/remotes/origin/$branch"; then
      printf 'The branch %s exists already: pick a new name, or leave out --from to use it as it is\n' "$branch" >&2
      return 1
    fi
    base=$(start_commit "$main" "$from") || { printf 'No branch or commit %s to start from\n' "$from" >&2; return 1; }
  fi
  folder="$(worktrees_root)/$(basename "$main")/$(slug "$branch")"
  try=$folder
  while [ -e "$try" ]; do try="$folder-$n"; n=$((n + 1)); done
  if git -C "$main" show-ref -q --verify "refs/heads/$branch"; then
    fast_forward "$main" "$branch"
    git -C "$main" worktree add -q "$try" "$branch" >&2 || return 1
  elif git -C "$main" show-ref -q --verify "refs/remotes/origin/$branch"; then
    git -C "$main" worktree add -q --track -b "$branch" "$try" "origin/$branch" >&2 || return 1
  else
    git -C "$main" worktree add -q --no-track -b "$branch" "$try" "$base" >&2 || return 1
  fi
  printf '%s\n' "$try"
}

# A new Herdr space in <folder> running argv, without taking the focus: a terminal whose
# herdr.space and herdr.tab labels Herdr does not know opens a new space. OMNIA_SPACE_LABELS: more
# --label arguments for its terminal (omnia-work --lead).
OMNIA_SPACE_LABELS=()
open_space() {
  local folder=$1
  shift
  hc run --json --bg --keep --no-parent --cwd "$folder" \
    --label "herdr.space=sp$(openssl rand -hex 16)" --label "herdr.tab=tb$(openssl rand -hex 16)" \
    ${OMNIA_SPACE_LABELS[@]+"${OMNIA_SPACE_LABELS[@]}"} -- "$@" | jq -r .address
}

# The live terminals led by $1, one address per line: those whose omnia.lead label (a sidebar drag;
# "none": dragged out) or, without one, hc parent is $1. hc ls --json carries no labels, so each
# terminal's are read with hc get.
team_of() {
  local lead=$1 address
  for address in $(hc ls --json | jq -r '.terminals[] | select((.state // "live") == "live") | .address'); do
    hc get "$address" --json 2> /dev/null | jq -r --arg p "$lead" \
      'select((((.labels["omnia.lead"] // "") | if . == "" then null else . end) // .parent) == $p) | .address' 2> /dev/null || true
  done
}
