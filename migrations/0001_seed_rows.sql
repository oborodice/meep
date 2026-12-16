-- 1行だけ持つテーブルの、最初の行(drizzle-kit generate --custom で作った、手書きのマイグレーション)
INSERT INTO `counters` (`name`, `value`) VALUES ('memos_seq', 0);--> statement-breakpoint
INSERT INTO `sign_in_throttle` (`id`, `failures`, `locked_until`) VALUES (1, 0, 0);
