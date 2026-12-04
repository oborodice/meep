-- 増え続ける番号を数える。memos.seq に振る番号はここから取る。
-- メモの最大の番号に1を足す方式にしないのは、古い削除済みのメモを本当に消したときに
-- 最大の番号が下がり、番号を使い回すおそれがあるため
CREATE TABLE counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

INSERT INTO counters (name, value) VALUES ('memos_seq', 0);
