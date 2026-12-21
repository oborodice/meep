#!/usr/bin/env bash
# アプリをビルドして、ブラウザに届く JS と CSS の大きさ (gzip) を出す。上限とは比べない:
# 変更の前と後で流して比べる(ファイル名の違いで、数バイトは揺れる)。<ref> を渡すと、その版を一時的な worktree でビルドする
set -euo pipefail

if [ $# -gt 1 ]; then
  echo "usage: scripts/bundle-size.sh [<ref>]" >&2
  exit 2
fi
top=$(git rev-parse --show-toplevel)
dir=$top
marker=$(mktemp)
tmp=""
cleanup() {
  rm -f "$marker"
  if [ -n "$tmp" ]; then git -C "$top" worktree remove --force "$tmp"; fi
}
trap cleanup EXIT
if [ $# -eq 1 ]; then
  # origin/main などの古い写しを測らないよう、先に取り寄せる
  git -C "$top" fetch -q
  tmp=$(mktemp -d)
  git -C "$top" worktree add -q --detach "$tmp" "$1"
  cp -cR "$top/node_modules" "$tmp/node_modules" 2>/dev/null || (cd "$tmp" && npm ci --silent)
  dir=$tmp
fi
cd "$dir"
touch "$marker"
npm run -s build >/dev/null

# 出力先はビルドの道具が決めるので、今のビルドで書かれた Service Worker から探す
sw=$(find . -path ./node_modules -prune -o -name sw.js -newer "$marker" -print | head -1)
if [ -z "$sw" ]; then
  echo "no sw.js from this build" >&2
  exit 1
fi
out=$(dirname "$sw")

total=0
other=""
while IFS= read -r f; do
  bytes=$(gzip -9c "$f" | wc -c | tr -d ' ')
  case "$f" in
    */sw.js | */sw.mjs | *.wasm) other+=$(printf '%8d  %s' "$bytes" "${f#"$out"/}")$'\n' ;;
    *)
      printf '%8d  %s\n' "$bytes" "${f#"$out"/}"
      total=$((total + bytes))
      ;;
  esac
done < <(find "$out" -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.css' -o -name '*.wasm' \) | sort)
printf '%8d  total of the JS and CSS above (bytes, gzip)\n' "$total"
echo "not counted (Service Worker, WebAssembly):"
printf '%s' "$other"
