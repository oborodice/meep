// 送信待ちがこの日数より長く残っていたら、理由を問わず目立たせる(裏で詰まっていることに気付けるように)。
// 数えるのは sync-status.svelte.ts、日数を文にするのは SyncStatus.svelte
export const STALE_AFTER_DAYS = 1;
