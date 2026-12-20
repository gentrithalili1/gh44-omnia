// The bash scripts behind a diff on the stage (io/diff.js runs them with exec). No imports, so
// tests/desk-diff.test.js runs them against a real git repo.
// The op script's exit codes: 2 nothing done (no worktree), 3 a step failed and was rolled back,
// 4 git apply --check refused a patch (the file changed), rolled back too.
export const EXIT_FAILED = 3;
export const EXIT_CONFLICT = 4;

// $1 the worktree, $2 the repo path. Read-only (as io/changes.js): no optional locks, no
// fsmonitor, no index refresh. User diff settings that change the output are turned off.
export const READ_FILE = `cd "$1" 2>/dev/null || exit 0
G() { git --no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false -c core.quotePath=false -c diff.noprefix=false -c diff.mnemonicPrefix=false -c diff.relative=false "$@"; }
D="--no-color --no-ext-diff --no-textconv"
S=$(printf '\\036')
p=$2
t=0
{ G ls-files --error-unmatch -- "$p" >/dev/null 2>&1 || G cat-file -e "HEAD:$p" 2>/dev/null; } && t=1
printf '%shead\\n' "$S"
if [ $t = 1 ]; then G diff $D HEAD -- "$p"; elif [ -e "$p" ]; then G diff $D --no-index -- /dev/null "$p"; fi
printf '%sstaged\\n' "$S"
[ $t = 1 ] && G diff $D --cached -- "$p"
printf '%sunstaged\\n' "$S"
if [ $t = 1 ]; then G diff $D -- "$p"; elif [ -e "$p" ]; then G diff $D --no-index -- /dev/null "$p"; fi
printf '%stracked\\n%s\\n' "$S" "$t"
exit 0`;

// Puts a snapshot back: the index entry ("mode sha", or none: removed from the index) and, when a
// backup folder is given, the file (copied back, or removed when it was not there).
const RESTORE_FN = `restore() {
  if [ -n "$ent" ]; then git update-index --add --cacheinfo "\${ent% *},\${ent#* },$p"; else git update-index --force-remove -- "$p"; fi
  if [ -n "$bak" ]; then
    if [ "$had" = 1 ]; then mkdir -p "$(dirname -- "$p")" && cp -pP "$bak/file" "$p"; else rm -f -- "$p"; fi
  fi
}`;

// $1 worktree, $2 path, $3 op (stage | unstage | discard | steps), then for steps pairs of
// "<git apply args>" "<patch>". Prints the snapshot: the entry, the backup folder, 1 if the file was there.
export const RUN_OP = `cd "$1" 2>/dev/null || { echo "the worktree is gone" >&2; exit 2; }
p=$2; op=$3; shift 3
ent=$(git ls-files -s -- "$p" | awk -F '\\t' '{ split($1, a, " "); if (a[3] == "0") { print a[1] " " a[2]; exit } }')
tmp=$(mktemp -d -t omnia-desk-diff.XXXXXX) || exit 2
bak=""; had=0
case "$op" in discard|steps-discard)
  bak=$tmp
  if [ -e "$p" ] || [ -L "$p" ]; then cp -pP "$p" "$bak/file" && had=1; fi ;;
esac
${RESTORE_FN}
fail() { restore >/dev/null 2>&1; printf '%s\\n' "$2" >&2; exit "$1"; }
case "$op" in
  stage) git add -A -- "$p" 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")" ;;
  unstage)
    if git cat-file -e "HEAD:$p" 2>/dev/null; then git restore --staged -- "$p" 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")"
    else git rm -q --cached --ignore-unmatch -- "$p" >/dev/null 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")"; fi ;;
  discard)
    if git cat-file -e "HEAD:$p" 2>/dev/null; then git checkout -q HEAD -- "$p" 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")"
    else { git rm -q --cached --ignore-unmatch -- "$p" >/dev/null && rm -f -- "$p"; } 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")"; fi ;;
  steps|steps-discard)
    n=0
    while [ $# -ge 2 ]; do
      n=$((n+1)); f="$tmp/step-$n.patch"
      printf '%s' "$2" > "$f"
      # shellcheck disable=SC2086
      git apply $1 --check "$f" 2>"$tmp/err" || fail ${EXIT_CONFLICT} "$(cat "$tmp/err")"
      # shellcheck disable=SC2086
      git apply $1 "$f" 2>"$tmp/err" || fail ${EXIT_FAILED} "$(cat "$tmp/err")"
      shift 2
    done ;;
  *) fail ${EXIT_FAILED} "unknown op $op" ;;
esac
printf '%s\\n%s\\n%s\\n' "$ent" "$bak" "$had"
exit 0`;

// $1 worktree, $2 path, $3 entry, $4 backup folder (empty: index only), $5 1 if the file was there.
export const RESTORE = `cd "$1" 2>/dev/null || { echo "the worktree is gone" >&2; exit 2; }
p=$2; ent=$3; bak=$4; had=$5
${RESTORE_FN}
restore`;
