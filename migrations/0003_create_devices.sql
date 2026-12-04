-- ログインした端末。端末トークンそのものは持たず、ハッシュだけを持つ(このテーブルが漏れても、なりすませないように)
CREATE TABLE devices (
  id           TEXT PRIMARY KEY,         -- サーバーで作ったUUID
  token_hash   TEXT NOT NULL UNIQUE,     -- 端末トークンのSHA-256(16進数)
  user_agent   TEXT NOT NULL,            -- ログインしたときのUser-Agent。端末の一覧で見分けるため(入力してもらわない)
  created_at   INTEGER NOT NULL,         -- ログインした時刻(ミリ秒)
  last_used_at INTEGER NOT NULL          -- 最後に使った時刻(ミリ秒)。長く使わなければ切れる
);
