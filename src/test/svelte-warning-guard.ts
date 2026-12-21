// Svelte が警告したら、そのテストを失敗にする。警告は開発用のビルド(テストもこれで動く)にしか出ず、
// テストが通ると、出力を探さない限り気づかないため
let warned: string[] = [];

// 警告の始まり(%c は、太字にする書式の印)。後ろの語が警告の名前
const SVELTE_WARNING = /^%c\[svelte\] (\w+)/;

// console.warn は1度だけ包む。vi.spyOn にしないのは、Vitest がテストごとに戻す(restoreMocks)ため。
// 包んだ上からテストが spy で黙らせた警告は、ここに届かず、数えない
const warn = console.warn.bind(console);
console.warn = (...args: unknown[]) => {
  const name = typeof args[0] === "string" ? SVELTE_WARNING.exec(args[0])?.[1] : undefined;
  if (name !== undefined) warned.push(name);
  warn(...args);
};

export function startSvelteWarningGuard(): void {
  warned = [];
}

export function stopSvelteWarningGuard(): void {
  if (warned.length > 0) {
    throw new Error(`Svelte warned: ${warned.join(", ")}`);
  }
}
