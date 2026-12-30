// 手元の D1 に、測るときのデータを入れる。サーバを止めてから呼ぶ(local-d1.ts)
import { openD1 } from "../../audit/scripts/app/local-d1.ts";
import { dataOf, statementsFor } from "./large-data.ts";

// 入れたものを返す
export function fillD1(memos: number, now: number): ReturnType<typeof dataOf> {
  const data = dataOf(memos, now);
  const d1 = openD1();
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
