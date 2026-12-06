// Background Sync の型(TypeScript の標準の型に入っていないため、使う分だけ書く)。
// 対応していないブラウザ(iPhone・Firefox)では sync がないため、省略できる形にする
interface SyncManager {
  register(tag: string): Promise<void>;
}

interface ServiceWorkerRegistration {
  readonly sync?: SyncManager;
}
