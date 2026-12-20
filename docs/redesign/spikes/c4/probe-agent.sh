#!/bin/sh
# A probe agent for spikes C4 and C9: reports `working` over OSC 7501 (the
# format spike C10 found), then prints a numbered line every second so the
# shots show whether a block kept its scrollback.
name="${1:-probe}"
printf '\033]7501;app=probe:state=working\007'
i=0
while :; do
  i=$((i + 1))
  printf '%s line %d\n' "$name" "$i"
  sleep 1
done
