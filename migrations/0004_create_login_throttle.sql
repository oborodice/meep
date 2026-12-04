-- ログインの失敗の記録(総当たり対策)。行は1つだけ(id = 1)。
-- 端末ごと・IPアドレスごとではなく、全体で数える(いくつものIPアドレスから試されても止められるように)
CREATE TABLE login_throttle (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  failures     INTEGER NOT NULL,   -- 続けて失敗した回数。成功したとき・止めたときに0に戻す
  locked_until INTEGER NOT NULL    -- この時刻(ミリ秒)まで、ログインを受け付けない
);

INSERT INTO login_throttle (id, failures, locked_until) VALUES (1, 0, 0);
