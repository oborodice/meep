import { sql, type SQL } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { MemoImage } from "#shared/image";

// D1 のテーブルの定義。クエリの型と、マイグレーションの SQL はここから作る(時刻はどれもミリ秒)。
// テーブルを変えるときは、ここを直してから npm run db:generate で migrations/ に SQL を作る(作った SQL は手で直さない)。
// 行を入れる等、定義で表せないものは npm run db:generate -- --custom --name <名前> で空のファイルを作り、そこに手で書く

// 端末(devices.id)ごとの、この行に最後に書いた変更の印(ChangeToken)。同じ変更の送り直しを見分ける(synced.ts の upsertChange)。
// 端末は1件ずつ順に送り、後の変更を送ってから前の変更を送り直すことはないため、端末ごとに最後の1つだけでよい。
// ただし、端末が応答を待つのをやめた通信は、後の変更より遅れて届くことがある。見分けられず、削除した行でなければ、前の変更が(間に届いたほかの端末の変更にも)勝つが、めったにないため、受け入れている。
// 見分けるときは、どの端末の印とも比べる(サインインし直すと、同じ端末でも ID が変わるため)。JSON の文字で持つ。画面には返さない
const changeTokens = () => text("change_tokens", { mode: "json" }).$type<Record<string, string>>();

// メモ。削除したメモも、ほかの端末に差分として伝えるために残す(論理削除)
export const memos = sqliteTable(
  "memos",
  {
    id: text("id").primaryKey(), // 端末で作ったUUID
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(), // 端末で書いた時刻。並び順に使う
    updatedAt: integer("updated_at").notNull(), // 端末で編集した時刻
    trashedAt: integer("trashed_at"), // ゴミ箱に入れた時刻。null ならゴミ箱に入っていない(戻したら null に戻る)
    // 端末の変更で trashedAt を書いたとき(メモを作る・ゴミ箱に入れる・戻す)に、その変更が届いた時刻(サーバの時計)。
    // ゴミ箱の期限を数えるのに使う(trash.ts)。画面には返さない。
    // 外部用の API で入れたとき・カテゴリの削除で入ったときは書かない(trashedAt がサーバの時計のため)
    trashReceivedAt: integer("trash_received_at"),
    // 入っているカテゴリの ID。null なら未分類。カテゴリを消しても書き換えない(消えたカテゴリの ID のままのこともある)ため、外部キーにしない
    categoryId: text("category_id"),
    // 付けた画像の一覧(ID・幅・高さ・形式)。JSON の文字で持つ。画像の中身は R2 に置く(app/images.ts)
    images: text("images", { mode: "json" }).$type<MemoImage[]>().notNull().default([]),
    changeTokens: changeTokens(),
    deletedAt: integer("deleted_at"), // 削除した時刻。null なら削除されていない
    seq: integer("seq").notNull(), // サーバが変更のたびに振る番号。差分の取得に使う
  },
  (t) => [
    uniqueIndex("memos_seq").on(t.seq),
    // 今あるメモ(isListed)を、書いた順に並べる。外部用 API の一覧(v1/memos.ts)が、返す行だけを読むように
    // (ないと、削除の印だけ残した行・ゴミ箱の行も毎回全部読み、無料枠の1日の読み取りの上限に近づく)
    index("memos_live_created").on(t.createdAt, t.id).where(isListed),
  ],
);

// 今あるメモ(削除もされず、ゴミ箱にもない)を選ぶ条件。
// 索引 memos_live_created でも使うため、変えるとマイグレーションが要る。and・isNull で書かないのも、作られる SQL の字面が変わり、同じ条件でも索引の作り直しになるため
export const isListed: SQL = sql`${memos.deletedAt} IS NULL AND ${memos.trashedAt} IS NULL`;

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
    changeTokens: changeTokens(),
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
  id: text("id").primaryKey(), // サーバで作ったUUID
  tokenHash: text("token_hash").notNull().unique(), // 端末トークンのSHA-256(16進数)
  userAgent: text("user_agent").notNull(), // サインインしたときのUser-Agent。端末の一覧で見分けるため
  createdAt: integer("created_at").notNull(), // サインインした時刻
  lastUsedAt: integer("last_used_at").notNull(), // 最後に使った時刻。長く使わなければ切れる
});

// サインインの失敗の記録(総当たり対策)。送り元ごとの行と、全体の行(key が "*")で数える。どちらの行も、無ければ数えるときに入れる。
// 送り元ごとに止め、他人が外しても持ち主は止まらないようにする。全体でも数え、いくつもの送り元から試されても止められるようにする。
// 送り元の行は、しばらく(worker/app/sign-in-throttle.ts の SOURCE_LIMIT.ms)失敗のないものを、サインインのときに消す
export const signInAttempts = sqliteTable("sign_in_attempts", {
  key: text("key").primaryKey(), // 送り元(worker/app/source-key.ts)か、全体("*")
  failures: integer("failures").notNull(), // 続けて失敗した回数。成功したとき・しばらく失敗がなかったとき(止める期限が過ぎたときも)に数え直す
  lastFailedAt: integer("last_failed_at").notNull(), // 最後に失敗した時刻
  lockedUntil: integer("locked_until").notNull(), // この時刻まで、この送り元(全体なら全て)のサインインを受け付けない
});
