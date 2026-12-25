#!/bin/sh
# Puts the released version on the public site without a bad moment in between: first its files, and only when they are
# really there the page that asks for them. DIR is a checkout of gh-pages, see site.sh. TEXT goes under both messages.
#   tools/publish.sh DIR [TEXT]
set -e
here=$(cd "$(dirname "$0")" && pwd); "$here/site.sh" "$1"; cd "$1"; text=$2
v=$(sed -n "s#.*SITE = \\['\\(v[0-9]*\\)/'.*#\\1#p" index.html); url=https://itamarbinyamin.github.io/29A2-D88D
git add -A; git reset -q -- index.html; git diff --cached --quiet || git commit -q -m "Billiards site: files of $v" -m "$text"; git push -q origin gh-pages
ok=0; n=0
while [ $ok -lt 5 ]; do                      # five times in a row, as different servers may answer
  good=1; for f in $(find "$v" a-* -type f | grep -v "/from$"); do [ "$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$url/$f")" = 200 ] || { good=0; break; }; done
  [ $good = 1 ] && ok=$((ok + 1)) || { ok=0; sleep 6; }
  n=$((n + 1)); [ $n -lt 60 ] || { echo "the files did not arrive; the page was left as it is"; exit 1; }
done
git add -A; git commit -q -m "Billiards site: $v" -m "$text"; git push -q origin gh-pages; echo "$v is on its way: $url/"
