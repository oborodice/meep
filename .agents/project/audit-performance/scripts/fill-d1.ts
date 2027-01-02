// 手元の D1 に、測るときのデータを入れる。サーバを止めてから呼ぶ(動いているサーバは、前の中身を持ち続ける)
import { openD1 } from "../../audit/scripts/local-d1.ts";
import { dataOf, statementsFor, type Data } from "./large-data.ts";

const STATE = ".cloudflare/state";

// 入れたものを返す
export function fillD1(memos: number, now: number, state = STATE): Data {
  const data = dataOf(memos, now);
  const d1 = openD1(state);
  try {
    d1.exec("BEGIN");
    for (const [sql, value] of statementsFor(data))
      d1.prepare(sql).run(...(value === undefined ? [] : [value]));
    d1.exec("COMMIT");
  } finally {
    d1.close();
  }
  return data;
}
