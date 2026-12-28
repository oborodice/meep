import { LOCALE } from "#shared/locale";

// 上限を超えたときに出す、今の文字数と上限(例: 123,456 / 100,000文字)。
// 桁区切りは画面の言葉に合わせる(LOCALE。端末の言語の設定に任せると、ドイツ語では 123.456 のように変わるため)
export function lengthLabel(text: string, max: number): string {
  return `${text.length.toLocaleString(LOCALE)} / ${max.toLocaleString(LOCALE)}文字`;
}

// lengthLabel を読み上げるときの文(例: 123,456文字、上限100,000文字)。「/」は「スラッシュ」と読まれるため、言葉にする
export function spokenLengthLabel(text: string, max: number): string {
  return `${text.length.toLocaleString(LOCALE)}文字、上限${max.toLocaleString(LOCALE)}文字`;
}
