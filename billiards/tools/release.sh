#!/bin/sh
# Makes the last commit the version that people play from the public link: index.html names it, with a number that
# goes up. Commit the game, run this, then commit index.html and push both.
set -e
cd "$(dirname "$0")/.."
git diff --quiet HEAD -- . || { echo "commit your changes first"; exit 1; }
sha=$(git rev-parse HEAD)
n=$(sed -n "s/.*RELEASE = \[\([0-9]*\), .*/\1/p" index.html)
sed -i.bak "s/RELEASE = \[[0-9]*, '[0-9a-f]*'\]/RELEASE = [$((n + 1)), '$sha']/" index.html && rm index.html.bak
grep -q "$sha" index.html && echo "release $((n + 1)): https://raw.githack.com/itamarbinyamin/29A2-D88D/$sha/billiards/index.html"
