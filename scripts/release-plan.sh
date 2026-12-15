#!/bin/bash
set -euo pipefail

# release-plan.sh - List the packages whose package.json version is not on npm
#
# Prints one `<dir>=<tag>` line per package, in the form the release workflow
# reads as job outputs:
#   react=schematic-react@1.26.0
#
# Usage:
#   ./scripts/release-plan.sh

cd "$(dirname "$0")/.."

for dir in js react vue angular components; do
    name=$(node -p "require('./${dir}/package.json').name")
    version=$(node -p "require('./${dir}/package.json').version")
    if [[ -n "$(npm view "${name}@${version}" version 2>/dev/null)" ]]; then
        continue
    fi
    echo "${dir}=${name#@schematichq/}@${version}"
done
