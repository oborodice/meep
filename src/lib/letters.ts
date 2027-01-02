// 拡張子を付ける(memo-name.ts と同じく、監査の道具が Node.js でもそのまま動かすため)
import { LOCALE } from "./locale.ts";

// 見て1文字に見えるものを1文字と数える(絵文字の中には、国旗・家族等、いくつもの文字を組み合わせて1つに見えるものがあるため)
export const letters = new Intl.Segmenter(LOCALE, { granularity: "grapheme" });
