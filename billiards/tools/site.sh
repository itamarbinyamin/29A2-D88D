#!/bin/sh
# Puts the released version into a checkout of the gh-pages branch, which is the public site:
#   git worktree add ../site gh-pages; tools/site.sh ../site; then commit and push there.
# Each version gets a folder, so nobody ever loads half of one and half of another. The one that is
# public now stays, for phones that hold its page and until the new page takes over. The big files sit in a folder named by what is in it, and stay in the phone's cache.
set -e
[ -d "$1" ] || { echo "usage: tools/site.sh DIR"; exit 1; }
site=$(cd "$1" && pwd); cd "$(dirname "$0")/.."
git diff --quiet HEAD -- . || { echo "commit your changes first"; exit 1; }
n=$(sed -n "s/.*RELEASE = \[\([0-9]*\), .*/\1/p" index.html)
big=a-$(git rev-parse HEAD:./assets | cut -c1-8)
live=$(sed -n "s#.*SITE = \\['\\(v[0-9]*\\)/'.*#\\1#p" "$site/index.html" 2>/dev/null || true)      # the version that people have on their screens now
for old in "$site"/v* "$site"/a-*; do
  case "$(basename "$old")" in "v$n" | "${live:-none}" | "$big") ;; v*) rm -rf "$old" ;; esac
done
rm -rf "$site/v$n"; mkdir -p "$site/v$n" "$site/$big"
cp -r css js vendor icon.png manifest.webmanifest privacy.html "$site/v$n/"; cp -r assets "$site/$big/"; cp icon.png manifest.webmanifest privacy.html "$site/"
sed -e "s#SITE = \['', ''\]#SITE = ['v$n/', '$big/']#" -e "s#\(href\|src\)=\"\(css/\|js/\|vendor/\|icon.png\)#\1=\"v$n/\2#g" index.html > "$site/index.html"; grep -q "SITE = \['v$n/'" "$site/index.html"
for old in "$site"/a-*; do grep -q "$(basename "$old")" "$site/index.html" "$site"/v*/from 2>/dev/null || rm -rf "$old"; done
echo "$big" > "$site/v$n/from"; touch "$site/.nojekyll"; echo "version $n is ready in $site"
