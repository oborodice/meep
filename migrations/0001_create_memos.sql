-- メモ。削除したメモも、ほかの端末に差分として伝えるために残す(論理削除)
CREATE TABLE memos (
  id         TEXT PRIMARY KEY,   -- 端末で作ったUUID
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL,   -- 端末で書いた時刻(ミリ秒)。並び順に使う
  updated_at INTEGER NOT NULL,   -- 端末で編集した時刻(ミリ秒)
  deleted_at INTEGER,            -- 削除した時刻(ミリ秒)。NULLなら削除されていない
  seq        INTEGER NOT NULL    -- サーバーが変更のたびに振る番号。差分の取得に使う
);

CREATE UNIQUE INDEX memos_seq ON memos (seq);
