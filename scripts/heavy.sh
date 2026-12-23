#!/usr/bin/env bash
# Runs one heavy job (typecheck, build, screenshot) at a time per slot, at low CPU priority.
# Usage: scripts/heavy.sh <command...>   e.g. scripts/heavy.sh pnpm typecheck
# HEAVY_SLOTS sets how many heavy jobs may run together (default 1 on a 2-CPU machine).
set -eu
slots="${HEAVY_SLOTS:-1}"
dir="${TMPDIR:-/tmp}/slipstream-heavy"
mkdir -p "$dir"
i=0
while :; do
  i=$(( i % slots + 1 ))
  exec 9>"$dir/slot-$i.lock"
  if flock -n 9; then break; fi
  # All slots busy: wait for the first one to free up, then retry
  if [ "$i" -eq "$slots" ]; then sleep 5; fi
done
exec nice -n 10 "$@"
