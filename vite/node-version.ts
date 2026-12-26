// テストが、mise.toml の指す Node.js で動いているかを確かめる(vitest.config.ts から使う)。
// 違う版では、足りない機能(古い版の navigator.locks 等)のために、何百ものテストが、原因の分からない言葉で落ちたため。
// 機能はマイナー版でも増えるため、メジャー版だけでなく、全部の桁を比べる

// miseToml は mise.toml の中身。running は、動いている Node.js の版
export function checkNodeVersion(miseToml: string, running: string): void {
  const pinned = miseToml.match(/^node = "([^"]+)"/m)?.[1];
  // mise.toml の書き方が変わったときに、黙って通さない
  if (pinned === undefined) throw new Error('mise.toml has no line like node = "26.0.0"');
  if (running === pinned) return;
  throw new Error(
    `mise.toml pins Node.js ${pinned}, but the tests run on ${running}: run "mise install", with mise activated in your shell`,
  );
}
