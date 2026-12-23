#!/bin/sh
# Points the public page at the last commit, so that every phone gets all files from one version.
# Commit the game, run this, then commit index.html and push both.
set -e
cd "$(dirname "$0")/.."
git diff --quiet HEAD -- . || { echo "commit your changes first"; exit 1; }
sha=$(git rev-parse HEAD)
sed -i.bak "s#\\(29A2-D88D/\\)[0-9a-f]\\{40\\}\\(/billiards/\\)#\\1$sha\\2#" index.html && rm index.html.bak
grep -q "$sha" index.html && echo "index.html now loads $sha"
