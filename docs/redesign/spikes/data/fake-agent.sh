#!/bin/sh
# A fake agent for spike C10. Reads OSC 7501 payloads, one per line, from the
# FIFO given as $1 and prints each as a report. It stays alive between reports,
# because hc drops a status when its reporter exits.
fifo="$1"
[ -p "$fifo" ] || mkfifo "$fifo"
while :; do
  while IFS= read -r line; do
    printf '\033]7501;%s\007' "$line"
    printf 'reported: %s\n' "$line"
  done < "$fifo"
done
