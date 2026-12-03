#!/usr/bin/env bash
# The dev install: setup.sh --dev links the mods from this checkout, so edits are live, and installs
# the full keys, settings and gh44 themes kept here. Pass --yes to skip the questions.
set -euo pipefail
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/setup.sh" --dev "$@"
