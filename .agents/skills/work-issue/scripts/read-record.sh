#!/usr/bin/env bash
# 使い方: read-record.sh <issue> [<pr>]
# issue と PR の記録(本文・コメント・レビューのコメント・コミット・差分の一覧)を、まとめて出す
set -euo pipefail
issue="$1"
pr="${2:-}"
comments='(.comments[] | "--- \(.author.login):\n\(.body)\n")'

echo "=== Issue #$issue"
gh issue view "$issue" --json title,state,body,comments \
  --jq '"\(.title) [\(.state)]\n\n\(.body)\n", '"$comments"
[ -z "$pr" ] && exit 0

echo
echo "=== Pull request #$pr"
gh pr view "$pr" --json title,state,headRefName,body,comments \
  --jq '"\(.title) [\(.state)] \(.headRefName)\n\n\(.body)\n", '"$comments"
echo
echo "=== Review comments"
gh api "repos/{owner}/{repo}/pulls/$pr/comments" \
  --jq '.[] | "\(.path):\(.line // .original_line) \(.user.login): \(.body)\n"'
echo "=== Commits"
gh pr view "$pr" --json commits --jq '.commits[] | "\(.oid[0:7]) \(.messageHeadline)"'
echo
echo "=== Files"
gh pr diff "$pr" --name-only
