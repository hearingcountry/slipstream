#!/usr/bin/env bash
# Runs one heavy job (typecheck, build, screenshot) at a time per slot, at low CPU priority.
# Usage: scripts/heavy.sh <command...>   e.g. scripts/heavy.sh pnpm typecheck
# HEAVY_SLOTS sets how many heavy jobs may run together (default 1 on a 2-CPU machine).
# Locks are directories (mkdir is atomic everywhere, including Git Bash on Windows where flock is missing).
set -eu
slots="${HEAVY_SLOTS:-1}"
dir="${TMPDIR:-/tmp}/slipstream-heavy"
mkdir -p "$dir"
i=0
while :; do
  i=$(( i % slots + 1 ))
  lock="$dir/slot-$i.d"
  # A lock left by a dead run (older than 30 minutes) is stale.
  [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +30 2>/dev/null)" ] && rmdir "$lock" 2>/dev/null || true
  if mkdir "$lock" 2>/dev/null; then break; fi
  if [ "$i" -eq "$slots" ]; then sleep 5; fi
done
trap 'rmdir "$lock" 2>/dev/null || true' EXIT
if command -v nice >/dev/null 2>&1; then nice -n 10 "$@"; else "$@"; fi
