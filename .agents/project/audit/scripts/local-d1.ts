// 手元の D1(workerd が置く SQLite のファイル)を、じかに開く。監査の道具(スキル audit)にも同じ役目のものがあるが、
// ここのスクリプトは、スキルなしで動くように、自分で持つ
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// state は、手元のデータの置き場所。終わったら close() する
export function openD1(state: string): DatabaseSync {
  const folder = join(state, "v3/d1");
  const files = existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: "utf8" })
        // metadata.sqlite は、D1 を動かす側の控えで、中身ではない
        .filter((path) => path.endsWith(".sqlite") && !path.endsWith("metadata.sqlite"))
    : [];
  if (files.length !== 1) throw new Error(`Expected one local D1 in ${folder}: ${files.length}`);
  return new DatabaseSync(join(folder, files[0]));
}

export function appliedMigrations(state: string): string[] {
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
