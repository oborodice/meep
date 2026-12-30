// メモ・カテゴリの行が変わったことを、同じ端末の画面に知らせる通り道(BroadcastChannel)。
// 画面同士の知らせ(src/lib/sync/other-tabs.ts)と、Service Worker からの知らせ(sw/send-left.ts)で使う

// 変わった・消えたものの ID だけを送る(受け取った画面は、行を端末から読み直す)
export type ChangeNotice = { saved: string[]; deleted: string[] };

export const CHANGE_CHANNELS = { memos: "meep-memos", categories: "meep-categories" } as const;
