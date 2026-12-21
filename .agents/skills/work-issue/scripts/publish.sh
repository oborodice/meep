#!/usr/bin/env bash
# 使い方: publish.sh <body-file> [<title>]
# 今のブランチを push し、PR がなければ作り、あれば本文(題を渡したら題も)を書き換える。その後、CI の結果を待って出す。
# 必須の checks が通ったら、setup-worktree.sh が worktree に付けた印を外す(通らなければ、直す間は付けたまま)
set -euo pipefail
body="$1"
title="${2:-}"
branch="$(git branch --show-current)"

# GitHub の案内(remote: の行)は出さない。エラーは出す
push() { git push -q "$@" 2> >(grep -v "^remote:" >&2); }

pr="$(gh pr list --head "$branch" --state open --json number --jq '.[0].number // empty')"
if [ -z "$pr" ]; then
  [ -n "$title" ] || { echo "a new pull request needs a title" >&2; exit 1; }
  push -u origin "$branch"
  url="$(gh pr create --base main --head "$branch" --title "$title" --body-file "$body")"
  pr="${url##*/}"
else
  push --force-with-lease origin "$branch"
  gh pr edit "$pr" --body-file "$body" ${title:+--title "$title"} >/dev/null
  url="$(gh pr view "$pr" --json url --jq .url)"
fi

echo "$url"
# 待つのは必須の checks だけ。出すのは全部
# 走り始める前に見ると「checks がない」で終わるため、少し待つ
sleep 10
passed=1
gh pr checks "$pr" --watch --required >/dev/null 2>&1 || passed=
gh pr checks "$pr" || true
if [ -n "$passed" ]; then
  git worktree unlock "$(git rev-parse --show-toplevel)" 2>/dev/null || true
  exit 0
fi
# 通らなかったときは、落ちた job のログ(落ちた step だけ)の終わりを出して、失敗で終わる
for job in $(gh pr checks "$pr" --json state,link --jq '.[] | select(.state == "FAILURE") | .link | sub(".*/job/"; "")'); do
  echo "=== failed job $job"
  gh run view --job "$job" --log-failed | tail -60
done
exit 1
