import { sql } from 'drizzle-orm'
import { check, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

// D1 のテーブルの定義。クエリの型はここから決まる。
// テーブルを作る・変えるのは migrations/ の SQL で、この定義と食い違わないように揃える(時刻はどれもミリ秒)

// メモ。削除したメモも、ほかの端末に差分として伝えるために残す(論理削除)
export const memos = sqliteTable(
  'memos',
  {
    id: text('id').primaryKey(), // 端末で作ったUUID
    body: text('body').notNull(),
    createdAt: integer('created_at').notNull(), // 端末で書いた時刻。並び順に使う
    updatedAt: integer('updated_at').notNull(), // 端末で編集した時刻
    deletedAt: integer('deleted_at'), // 削除した時刻。null なら削除されていない
    seq: integer('seq').notNull(), // サーバーが変更のたびに振る番号。差分の取得に使う
  },
  (t) => [uniqueIndex('memos_seq').on(t.seq)],
)

// 増え続ける番号を数える。memos.seq に振る番号はここから取る
export const counters = sqliteTable('counters', {
  name: text('name').primaryKey(),
  value: integer('value').notNull(),
})

// ログインした端末。端末トークンそのものは持たず、ハッシュだけを持つ(このテーブルが漏れても、なりすませないように)
export const devices = sqliteTable('devices', {
  id: text('id').primaryKey(), // サーバーで作ったUUID
  tokenHash: text('token_hash').notNull().unique(), // 端末トークンのSHA-256(16進数)
  userAgent: text('user_agent').notNull(), // ログインしたときのUser-Agent。端末の一覧で見分けるため
  createdAt: integer('created_at').notNull(), // ログインした時刻
  lastUsedAt: integer('last_used_at').notNull(), // 最後に使った時刻。長く使わなければ切れる
})

// ログインの失敗の記録(総当たり対策)。行は1つだけ(id = 1)
export const loginThrottle = sqliteTable(
  'login_throttle',
  {
    id: integer('id').primaryKey(),
    failures: integer('failures').notNull(), // 続けて失敗した回数
    lockedUntil: integer('locked_until').notNull(), // この時刻まで、ログインを受け付けない
  },
  (t) => [check('login_throttle_single_row', sql`${t.id} = 1`)],
)
