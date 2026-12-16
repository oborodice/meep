import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { MemoImage } from "#shared/image";

// D1 のテーブルの定義。クエリの型と、マイグレーションの SQL はここから作る(時刻はどれもミリ秒)。
// テーブルを変えるときは、ここを直してから npm run db:generate で migrations/ に SQL を作る(作った SQL は手で直さない)。
// 行を入れる等、定義で表せないものは npm run db:generate -- --custom --name <名前> で空のファイルを作り、そこに手で書く

// メモ。削除したメモも、ほかの端末に差分として伝えるために残す(論理削除)
export const memos = sqliteTable(
  "memos",
  {
    id: text("id").primaryKey(), // 端末で作ったUUID
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(), // 端末で書いた時刻。並び順に使う
    updatedAt: integer("updated_at").notNull(), // 端末で編集した時刻
    trashedAt: integer("trashed_at"), // ゴミ箱に入れた時刻。null ならゴミ箱に入っていない(戻したら null に戻る)
    // 入っているカテゴリの ID。null なら未分類。カテゴリを消しても書き換えない(消えたカテゴリの ID のままのこともある)ため、外部キーにしない
    categoryId: text("category_id"),
    // 付けた画像の一覧(ID・幅・高さ・形式)。JSON の文字で持つ。画像の中身は R2 に置く(app/images.ts)
    images: text("images", { mode: "json" }).$type<MemoImage[]>().notNull().default([]),
    deletedAt: integer("deleted_at"), // 削除した時刻。null なら削除されていない
    seq: integer("seq").notNull(), // サーバーが変更のたびに振る番号。差分の取得に使う
  },
  (t) => [uniqueIndex("memos_seq").on(t.seq)],
);

// カテゴリ。メモと同じく、削除したカテゴリも差分として伝えるために残す(論理削除)。
// 番号(seq)は、メモと同じ counters の番号から取る(メモとカテゴリで番号は重ならない)
export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(), // 端末で作ったUUID
    name: text("name").notNull(),
    position: integer("position").notNull(), // サイドバーでの並び順(小さいほど上)
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"), // 削除した時刻。null なら削除されていない
    seq: integer("seq").notNull(),
  },
  (t) => [uniqueIndex("categories_seq").on(t.seq)],
);

// 増え続ける番号を数える。memos.seq・categories.seq に振る番号はここから取る。
// メモの最大の番号に1を足す方式にしないのは、古い削除済みのメモを本当に消したときに
// 最大の番号が下がり、番号を使い回すおそれがあるため。最初の行は migrations/0001_seed_rows.sql で入れる
export const counters = sqliteTable("counters", {
  name: text("name").primaryKey(),
  value: integer("value").notNull(),
});

// サインインした端末。端末トークンそのものは持たず、ハッシュだけを持つ(このテーブルが漏れても、なりすませないように)
export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(), // サーバーで作ったUUID
  tokenHash: text("token_hash").notNull().unique(), // 端末トークンのSHA-256(16進数)
  userAgent: text("user_agent").notNull(), // サインインしたときのUser-Agent。端末の一覧で見分けるため
  createdAt: integer("created_at").notNull(), // サインインした時刻
  lastUsedAt: integer("last_used_at").notNull(), // 最後に使った時刻。長く使わなければ切れる
});

// サインインの失敗の記録(総当たり対策)。行は1つだけ(id = 1。最初の行は migrations/0001_seed_rows.sql で入れる)。
// 端末ごと・IPアドレスごとではなく、全体で数える(いくつものIPアドレスから試されても止められるように)
export const signInThrottle = sqliteTable(
  "sign_in_throttle",
  {
    id: integer("id").primaryKey(),
    failures: integer("failures").notNull(), // 続けて失敗した回数。成功したとき・止めたときに0に戻す
    lockedUntil: integer("locked_until").notNull(), // この時刻まで、サインインを受け付けない
  },
  (t) => [check("sign_in_throttle_single_row", sql`${t.id} = 1`)],
);
