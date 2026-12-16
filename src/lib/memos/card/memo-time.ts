import { LOCALE } from "#shared/locale";

// メモの作成・更新の日時を、画面に出す書き方にする(例: 2026/12/17 14:05)。
// 作成と更新は、いつも同じ書き方にする(今日なら時刻だけ等、日時によって変えると、並べたときに形がそろわないため)。
// 並び(年月日の順・区切り)は画面の言葉(LOCALE)に任せ、言語を替えてもそのまま使えるようにする。
// 時刻は、保存している時刻(ミリ秒。どこでも同じ1つの時点)を、端末のタイムゾーンで出す。
// timeZone はテスト用(どの端末でも同じ結果にするため)。省くと端末のタイムゾーン
export function formatMemoTime(time: number, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(time);
}
