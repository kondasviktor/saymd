#!/usr/bin/env bash
# Runs a CI step and shows the useful lines of its output on the run's summary page.
#   scripts/ci.sh "<title>" "<grep pattern for the summary>" command…
set -uo pipefail
title=$1 pattern=$2
shift 2
log=$(mktemp)
"$@" 2>&1 | tee "$log"
status=$?
level=notice
[ $status -ne 0 ] && level=error
text=$(grep -E "$pattern" "$log" | sed $'s/\x1b\\[[0-9;]*m//g' | cut -c1-260 | head -60)
[ -z "$text" ] && text=$(tail -25 "$log" | cut -c1-260)
text=${text//'%'/'%25'}
text=${text//$'\n'/'%0A'}
echo "::$level title=$title::$text"
exit $status
