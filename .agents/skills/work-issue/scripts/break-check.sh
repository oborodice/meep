#!/usr/bin/env bash
# 使い方: break-check.sh <file> <search> <replace> <test-file>…
# <file> の中の <search>(1か所だけ)を <replace> に置き換えて壊し、テストを流して、元に戻す。
# テストが落ちれば、そのテストは壊れたコードを見つけられる
set -euo pipefail
file="$1"; search="$2"; replace="$3"; shift 3

count="$(SEARCH="$search" perl -0ne '$n = () = /\Q$ENV{SEARCH}\E/g; print $n' "$file")"
[ "$count" = 1 ] || { echo "'$search' occurs $count times in $file, not once" >&2; exit 2; }

backup="$(mktemp)"
cp "$file" "$backup"
# 途中で止めても、元に戻す
trap 'cp "$backup" "$file"; rm -f "$backup"' EXIT
SEARCH="$search" REPLACE="$replace" perl -0pi -e 's/\Q$ENV{SEARCH}\E/$ENV{REPLACE}/' "$file"

if out="$(npx vitest run "$@" 2>&1)"; then
  echo "NOT CAUGHT: the tests pass with the break"
  exit 1
fi
# 読めないファイルは、テストが落ちたのではなく、流れなかっただけ
if ! grep -Eq "Tests +.*[0-9]+ failed" <<<"$out"; then
  echo "$out" | tail -20 >&2
  echo "the tests didn't run with the break; keep it valid JavaScript" >&2
  exit 2
fi
echo "caught: the tests fail with the break"
# どのテストが見つけたか
grep -E "^ FAIL " <<<"$out" || true
