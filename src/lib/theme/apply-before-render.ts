// 選んだテーマ(ライト・ダーク)を、描画の前に当てる。画面の JS を待つと、開いた一瞬だけ違う色が見えるため。
// 画面の JS とは別の、普通のスクリプト(theme.js)にして、index.html の head の終わりから待たせる形で読む(vite.config.ts・vite/classic-script.ts)
import { applyTheme, readTheme } from "./theme";

try {
  applyTheme(readTheme());
} catch {
  // 端末の保存場所を読めなければ(ブラウザの設定で禁じている等)、端末に合わせた色のまま開く
}
