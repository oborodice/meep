import { hasFinePointer } from "./pointer";

// 選ぶと、スマホで画面のキーボードが出る欄(書く欄・カードの本文・カテゴリの名前・パスフレーズ)
const TEXT_FIELD = "textarea, input:not([type=checkbox], [type=radio], [type=file])";

const textFieldFocused = () => document.activeElement?.matches(TEXT_FIELD) ?? false;

// 画面のキーボードが出ているとみなすか(指で触る端末(スマホ)で、入力欄を選んでいる)。キーボードは、画面の下に重なる
export function screenKeyboardShown(): boolean {
  return !hasFinePointer() && textFieldFocused();
}

// プログラムで入力欄を選んでよいか。指で触る端末(スマホ)では、入力欄を選んでいる(キーボードがもう出ている)ときだけ。
// 選ぶとキーボードが出て、画面を覆うため。よくなければ、入力欄でない所(カードの行・「画像を添付」・空の文言・見出し)を選ぶ。
// 選んでいる所が消える前に確かめる(消えた後は、選択がページの頭に落ち、何を選んでいたか分からないため)
export function mayFocusTextField(): boolean {
  return hasFinePointer() || textFieldFocused();
}
