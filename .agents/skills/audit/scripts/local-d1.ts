// 手元の D1(サーバや cf --local が使うもの)を、じかに読み書きし、前の状態に戻す道具。使い方は、audit-operations の trying-out.md にある。
// cf d1 query は --local では動かず、付けなければ本物の D1 に届くため、使わない。
// どれも、サーバを止めてから呼ぶ(動いているサーバは、前の中身を持ち続ける)
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// 手元のデータの置き場所(監査の worktree の一番上から)
const STATE = ".cloudflare/state";
const folderOf = (state: string) => join(state, "v3/d1");

// D1 を開く。close() してからサーバを動かす
export function openD1(state = STATE): DatabaseSync {
  const folder = folderOf(state);
  const files = existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: "utf8" })
        // metadata.sqlite は、D1 を動かす側の控えで、中身ではない
        .filter((path) => path.endsWith(".sqlite") && !path.endsWith("metadata.sqlite"))
    : [];
  if (files.length !== 1) throw new Error(`Expected one local D1 in ${folder}: ${files.length}`);
  return new DatabaseSync(join(folder, files[0]!));
}

export function appliedMigrations(state = STATE): string[] {
  const d1 = openD1(state);
  try {
    return d1
      .prepare("SELECT name FROM d1_migrations ORDER BY id")
      .all()
      .map(({ name }) => String(name));
  } finally {
    d1.close();
  }
}

// D1 だけを写しておく。後で restoreD1 に同じフォルダを渡すと、D1 だけがその時に戻り、R2 はそのまま残る
// (本物の D1 を、Time Travel で前の時点に戻したときと同じ)
export function saveD1(copy: string, state = STATE): void {
  // D1 がなければ、前の写しを消す前に止まる
  openD1(state).close();
  rmSync(copy, { recursive: true, force: true });
  cpSync(folderOf(state), copy, { recursive: true });
}

export function restoreD1(copy: string, state = STATE): void {
  if (!existsSync(copy)) throw new Error(`No copy in ${copy}`);
  rmSync(folderOf(state), { recursive: true, force: true });
  cpSync(copy, folderOf(state), { recursive: true });
}
