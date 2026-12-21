#!/usr/bin/env bash
# 使い方: squash.sh
# fixup のコミット(git commit --fixup <commit>)を、それぞれの元のコミットにまとめる。
# rebase はコミットのときのフックを通らないため、まとめた後に、型・lint・書式を確かめる
set -euo pipefail

# rebase は、コミットしていない変更があると始まらない。退避(stash)は、ほかの worktree と共有のため使わない
if [ -n "$(git status --porcelain)" ]; then
  echo "commit or discard the remaining changes first" >&2
  exit 1
fi
GIT_SEQUENCE_EDITOR=: git rebase -q --autosquash origin/main
git log --oneline origin/main..
npm run -s check && npm run -s lint && npm run -s format:check
