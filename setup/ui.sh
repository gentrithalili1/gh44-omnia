# The setup's terminal look and prompts. Source it; works on macOS's bash 3.2 and Git Bash.
# Prompts put their answer in ANSWER (ANSWERS for a multi pick) instead of printing it, so the
# screen and the answer never mix.
#
# UI_MODE picks how prompts work: tty (arrow keys), plain (typed lines) or defaults (no
# questions, every default taken). Unset: defaults with UI_ASSUME_YES=1, tty in a terminal,
# else plain.

if [ -z "${UI_MODE:-}" ]; then
  if [ "${UI_ASSUME_YES:-0}" = 1 ]; then
    UI_MODE=defaults
  elif [ -t 0 ] && [ -t 1 ]; then
    UI_MODE=tty
  else
    UI_MODE=plain
  fi
fi

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  UI_BOLD=$'\033[1m' UI_DIM=$'\033[2m' UI_RESET=$'\033[0m'
  UI_GREEN=$'\033[32m' UI_YELLOW=$'\033[33m' UI_RED=$'\033[31m' UI_CYAN=$'\033[36m'
else
  UI_BOLD='' UI_DIM='' UI_RESET='' UI_GREEN='' UI_YELLOW='' UI_RED='' UI_CYAN=''
fi

UI_ESC=$'\033'
# Width of the name column in ui_ok / ui_fail lines.
UI_NAME_WIDTH=10

ANSWER=''
ANSWERS=()

ui_title() {
  printf '\n  %s%s%s\n' "$UI_BOLD" "$1" "$UI_RESET"
  [ -n "${2:-}" ] && printf '  %s%s%s\n' "$UI_DIM" "$2" "$UI_RESET"
  return 0
}

ui_section() { printf '\n%s▸ %s%s\n' "$UI_BOLD" "$1" "$UI_RESET"; }

# A line with a name column and a dim note: ui_ok gh "GitHub CLI". One argument: just the text.
ui_line() {
  local mark=$1 color=$2 name=$3 note=${4:-}
  if [ -n "$note" ]; then
    printf '  %s%s%s %-*s %s%s%s\n' "$color" "$mark" "$UI_RESET" "$UI_NAME_WIDTH" "$name" "$UI_DIM" "$note" "$UI_RESET"
  else
    printf '  %s%s%s %s\n' "$color" "$mark" "$UI_RESET" "$name"
  fi
}
ui_ok() { ui_line '✓' "$UI_GREEN" "$1" "${2:-}"; }
ui_warn() { ui_line '!' "$UI_YELLOW" "$1" "${2:-}"; }
ui_fail() { ui_line '✗' "$UI_RED" "$1" "${2:-}"; }
# Indented under the line before it, for a fix or an explanation.
ui_hint() { printf '    %s%s%s\n' "$UI_DIM" "$1" "$UI_RESET"; }

# The question, then the answer on one line once given: "  Tabs › GitHub, Linear".
ui_answered() { printf '  %s %s›%s %s\n' "$1" "$UI_CYAN" "$UI_RESET" "$2"; }

# Hidden input, for keys and tokens. Empty: skipped. Never echoed back, also when the output is
# piped (plain mode) but the keyboard is still a terminal.
ui_secret() {
  local question=$1 reply=''
  if [ "$UI_MODE" = defaults ]; then
    ANSWER=''
    return 0
  fi
  printf '  %s ' "$question"
  if [ -t 0 ]; then
    IFS= read -rs reply || true
    printf '\n'
  else
    IFS= read -r reply || true
  fi
  ANSWER=$reply
}

# A line of text, with a default an empty answer keeps. In ANSWER.
ui_text() {
  local question=$1 default=${2:-} reply=''
  if [ "$UI_MODE" = defaults ]; then
    ANSWER=$default
    return 0
  fi
  printf '  %s %s%s%s ' "$question" "$UI_DIM" "${default:+[$default]}" "$UI_RESET"
  IFS= read -r reply || true
  ANSWER=${reply:-$default}
  [ "$UI_MODE" = tty ] && printf '%s%s[2K' "${UI_ESC}[1A" "$UI_ESC"
  [ "$UI_MODE" = plain ] || ui_answered "$question" "$ANSWER"
}

# Yes or no; returns 0 for yes. default: y or n.
ui_confirm() {
  local question=$1 default=${2:-n} reply='' hint='[y/N]'
  [ "$default" = y ] && hint='[Y/n]'
  if [ "$UI_MODE" = defaults ]; then
    reply=$default
  else
    printf '  %s %s%s%s ' "$question" "$UI_DIM" "$hint" "$UI_RESET"
    IFS= read -r reply || true
    reply=${reply:-$default}
    [ "$UI_MODE" = tty ] && printf '%s%s[2K' "${UI_ESC}[1A" "$UI_ESC"
  fi
  case "$reply" in
    [yY]*) [ "$UI_MODE" = plain ] || ui_answered "$question" yes; return 0 ;;
    *) [ "$UI_MODE" = plain ] || ui_answered "$question" no; return 1 ;;
  esac
}

# One key from the keyboard: up, down, space, enter, or the character itself.
ui_read_key() {
  local key='' rest=''
  IFS= read -rsn1 key || { UI_KEY=enter; return 0; }
  case "$key" in
    "$UI_ESC")
      IFS= read -rsn2 rest || true
      case "$rest" in
        '[A' | 'OA') UI_KEY=up ;;
        '[B' | 'OB') UI_KEY=down ;;
        *) UI_KEY=other ;;
      esac
      ;;
    '') UI_KEY=enter ;;
    ' ') UI_KEY=space ;;
    k) UI_KEY=up ;;
    j) UI_KEY=down ;;
    *) UI_KEY=$key ;;
  esac
}

# Draws a pick list; checked: a string of 0/1 per item, empty for a single pick.
ui_draw_list() {
  local cursor=$1 checked=$2 i=0 item pointer box
  shift 2
  for item in "$@"; do
    pointer='  ' box=''
    [ "$i" = "$cursor" ] && pointer="${UI_CYAN}›${UI_RESET} "
    if [ -n "$checked" ]; then
      if [ "${checked:$i:1}" = 1 ]; then box="${UI_GREEN}[x]${UI_RESET} "; else box='[ ] '; fi
    fi
    printf '%s[2K    %s%s%s\n' "$UI_ESC" "$pointer" "$box" "$item"
    i=$((i + 1))
  done
}

# How a list of $1 items is asked: arrow keys need it to fit the terminal, since the redraw moves
# up over it; a taller one is asked as typed numbers.
ui_list_mode() {
  local rows
  # Braced, so a missing /dev/tty (no terminal, as with --yes from a script) says nothing.
  rows=$({ stty size < /dev/tty; } 2> /dev/null | cut -d' ' -f1 || true)
  if [ "$UI_MODE" = tty ] && [ -n "$rows" ] && [ "$(($1 + 2))" -ge "$rows" ]; then echo plain; else echo "$UI_MODE"; fi
}

# Moves the cursor back up over a drawn list of $1 lines.
ui_redraw_from() { printf '%s[%sA' "$UI_ESC" "$1"; }

# One of several: ui_pick_one "Theme" 0 gh44-dark gh44-light none. The number is the default's index.
ui_pick_one() {
  local question=$1 cursor=$2 count reply=''
  shift 2
  local items=("$@")
  count=${#items[@]}
  case "$(ui_list_mode "$count")" in
    defaults) ;;
    plain)
      printf '  %s\n' "$question"
      local i=0
      for item in "${items[@]}"; do printf '    %s) %s\n' "$((i + 1))" "$item"; i=$((i + 1)); done
      printf '  Number %s(%s)%s: ' "$UI_DIM" "$((cursor + 1))" "$UI_RESET"
      IFS= read -r reply || true
      case "$reply" in
        '' | *[!0-9]*) ;;
        *) [ "$reply" -ge 1 ] && [ "$reply" -le "$count" ] && cursor=$((reply - 1)) ;;
      esac
      ;;
    tty)
      printf '  %s %s(↑↓, enter)%s\n' "$question" "$UI_DIM" "$UI_RESET"
      printf '%s[?25l' "$UI_ESC"
      ui_draw_list "$cursor" '' "${items[@]}"
      while ui_read_key && [ "$UI_KEY" != enter ]; do
        case "$UI_KEY" in
          up) cursor=$(((cursor + count - 1) % count)) ;;
          down) cursor=$(((cursor + 1) % count)) ;;
        esac
        ui_redraw_from "$count"
        ui_draw_list "$cursor" '' "${items[@]}"
      done
      ui_redraw_from "$((count + 1))"
      printf '%s[J%s[?25h' "$UI_ESC" "$UI_ESC"
      ;;
  esac
  ANSWER=${items[$cursor]}
  [ "$UI_MODE" = plain ] || ui_answered "$question" "$ANSWER"
}

# Several of several: ui_pick_many "Tabs" +GitHub +Linear On-call. A leading + starts it checked.
# The checked items go in ANSWERS, in list order.
ui_pick_many() {
  local question=$1 checked='' cursor=0 count i reply='' n
  shift
  local items=() item
  for item in "$@"; do
    case "$item" in
      +*) items+=("${item#+}"); checked="${checked}1" ;;
      *) items+=("$item"); checked="${checked}0" ;;
    esac
  done
  count=${#items[@]}
  case "$(ui_list_mode "$count")" in
    defaults) ;;
    plain)
      printf '  %s\n' "$question"
      i=0
      for item in "${items[@]}"; do
        if [ "${checked:$i:1}" = 1 ]; then printf '    %s) [x] %s\n' "$((i + 1))" "$item"; else printf '    %s) [ ] %s\n' "$((i + 1))" "$item"; fi
        i=$((i + 1))
      done
      printf '  Numbers to keep, like 1 3 %s(enter keeps the [x] ones)%s: ' "$UI_DIM" "$UI_RESET"
      IFS= read -r reply || true
      if [ -n "$reply" ]; then
        checked=''
        i=0
        while [ "$i" -lt "$count" ]; do checked="${checked}0"; i=$((i + 1)); done
        for n in $reply; do
          case "$n" in
            *[!0-9]*) ;;
            *) [ "$n" -ge 1 ] && [ "$n" -le "$count" ] && checked="${checked:0:$((n - 1))}1${checked:$n}" ;;
          esac
        done
      fi
      ;;
    tty)
      printf '  %s %s(↑↓, space toggles, enter)%s\n' "$question" "$UI_DIM" "$UI_RESET"
      printf '%s[?25l' "$UI_ESC"
      ui_draw_list "$cursor" "$checked" "${items[@]}"
      while ui_read_key && [ "$UI_KEY" != enter ]; do
        case "$UI_KEY" in
          up) cursor=$(((cursor + count - 1) % count)) ;;
          down) cursor=$(((cursor + 1) % count)) ;;
          space)
            if [ "${checked:$cursor:1}" = 1 ]; then n=0; else n=1; fi
            checked="${checked:0:$cursor}${n}${checked:$((cursor + 1))}"
            ;;
        esac
        ui_redraw_from "$count"
        ui_draw_list "$cursor" "$checked" "${items[@]}"
      done
      ui_redraw_from "$((count + 1))"
      printf '%s[J%s[?25h' "$UI_ESC" "$UI_ESC"
      ;;
  esac
  ANSWERS=()
  i=0
  for item in "${items[@]}"; do
    [ "${checked:$i:1}" = 1 ] && ANSWERS+=("$item")
    i=$((i + 1))
  done
  if [ "$UI_MODE" != plain ]; then
    local shown='none'
    if [ "${#ANSWERS[@]}" -gt 0 ]; then shown=$(printf '%s, ' "${ANSWERS[@]}"); shown=${shown%, }; fi
    ui_answered "$question" "$shown"
  fi
}

# The cursor comes back if the setup stops in the middle of a pick.
ui_restore_cursor() { [ "$UI_MODE" = tty ] && printf '%s[?25h' "$UI_ESC"; return 0; }
