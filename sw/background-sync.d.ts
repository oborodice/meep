// Background Sync の型(TypeScript の標準の型に入っていないため、使う分だけ書く)。
// ブラウザが「つながったので送って」と Service Worker を起こすときの sync イベント
interface SyncEvent extends ExtendableEvent {
  readonly tag: string;
}

interface ServiceWorkerGlobalScopeEventMap {
  sync: SyncEvent;
}
