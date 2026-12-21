#!/usr/bin/env bash
# 使い方: setup-worktree.sh --new <branch>(新しい作業) | setup-worktree.sh <branch>(続きの作業)
# 新しい作業は origin/main から作り、続きの作業は origin のブランチを取り出す。
# ほかの作業の worktree・ブランチを取り違えたり、ほかのエージェントが使っている worktree に入ったりしないよう、合わないときは止まる。
# 使っている間は worktree に印を付け(git worktree lock)、publish.sh が CI の通った後に外す
set -euo pipefail
new=
if [ "${1:-}" = "--new" ]; then
  new=1
  shift
fi
branch="$1"
case "$branch" in */*) echo "branch name without '/': $branch" >&2; exit 1 ;; esac

cd "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
dir="$PWD/.claude/worktrees/$branch"
git fetch -q origin
remote="$(git rev-parse -q --verify "refs/remotes/origin/$branch" || true)"

if [ -n "$new" ] && { [ -e "$dir" ] || [ -n "$remote" ] || git show-ref -q --verify "refs/heads/$branch"; }; then
  echo "$branch is already taken (worktree or branch); pick another name" >&2
  exit 1
fi
if [ -z "$new" ] && [ -z "$remote" ]; then
  echo "origin/$branch doesn't exist; for new work, pass --new" >&2
  exit 1
fi

# 前の作業が残した worktree は、印がなく、変更が残っていないときだけ使い直し、origin の中身に合わせる
# (origin のブランチは、main に載せ直すと変わる)。先に印を付けるのは、2つのエージェントが同時に来ても、片方だけが通るようにするため
if [ -d "$dir" ]; then
  if ! git worktree lock --reason work-issue "$dir" 2>/dev/null; then
    echo "$dir is locked: another agent is using it. If none is, run: git worktree unlock $dir" >&2
    exit 1
  fi
  if [ -n "$(git -C "$dir" status --porcelain)" ]; then
    git worktree unlock "$dir"
    echo "$dir has uncommitted changes; another agent may be using it" >&2
    exit 1
  fi
  # 前の中身は、git reflog に残る
  git -C "$dir" checkout -q -B "$branch" "origin/$branch"
  echo "reusing the existing worktree, at origin/$branch" >&2
  echo "$dir"
  exit 0
fi

if [ -n "$new" ]; then
  git worktree add -q --lock --reason work-issue "$dir" -b "$branch" origin/main
else
  git worktree add -q --lock --reason work-issue "$dir" -B "$branch" "origin/$branch"
fi
# 元の場所の node_modules を写す。リンクにすると、Vite が worktree の外のファイル(画像の縮小に使う .wasm)を配らない。
# macOS(APFS)では中身を写さない複製(-c)で一瞬で済み、ほかでは入れ直す
cp -cR node_modules "$dir/node_modules" 2>/dev/null || (cd "$dir" && npm ci --silent)
echo "$dir"
