#!/usr/bin/env bash
# Usage: test/container.sh COMMAND...: runs COMMAND in Playwright's container, where every machine has the same browsers and
# fonts. The pictures *-linux.png are from there: `npm run test:container -- --update-snapshots` renews them.
# CONTAINER_OPTIONS: more options for `docker run`, such as "--cpus=5 --memory=3g".
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(sed -n '/"node_modules\/@playwright\/test"/,/"version"/s/.*"version": "\(.*\)".*/\1/p' package-lock.json)
# Its packages are of Linux, so they do not go into the folder: one volume for each lock file.
packages=candlespan-modules-$(cksum < package-lock.json | cut -d ' ' -f 1)
# shellcheck disable=SC2086 # the options are several words
exec docker run --rm --init --shm-size=1g ${CONTAINER_OPTIONS:-} \
  -v "$PWD:/work" -v "$packages:/work/node_modules" -w /work -e CI=1 -e TEST_CONTAINER=1 -e GITHUB_ACTIONS \
  "mcr.microsoft.com/playwright:v$version-noble" bash -c '
    [ -e node_modules/.ready ] || { npm ci --no-audit --no-fund && touch node_modules/.ready; } || exit
    # Firefox has no WebGL 2 without a screen.
    PATH=$PWD/node_modules/.bin:$PATH xvfb-run -a "$@"; code=$?
    # What was written belongs to whoever has the folder, and not to root.
    chown -R "$(stat -c %u:%g package.json)" test test-results dist 2>/dev/null
    exit $code' container "$@"
