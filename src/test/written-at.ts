import type { Memo } from "#shared/memo";
import { memo } from "#shared/test/memo";

// 書いた時刻を決めたメモ(並び順を確かめるため)
export function writtenAt(id: string, createdAt: number, body = id): Memo {
  return memo(id, body, { createdAt, updatedAt: createdAt });
}
