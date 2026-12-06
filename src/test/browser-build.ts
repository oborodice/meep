// *.svelte.ts を動かすテスト(unit-svelte・device)の環境。Node.js で動かすが、Vite にはブラウザ向けとして変換させる(viteEnvironment: 'client')。
// 既定の Node.js の環境では、Svelte のプラグインが *.svelte.ts をサーバー向けに変換し、$effect が消えてしまうため
import type { Environment } from "vitest/runtime";

export default {
  name: "browser-build",
  viteEnvironment: "client",
  // Node.js のまま動かすため、グローバルには何も足さない(IndexedDB は ./indexeddb.ts で置く)
  setup() {
    return { teardown() {} };
  },
} satisfies Environment;
