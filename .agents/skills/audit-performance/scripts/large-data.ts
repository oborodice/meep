// 測るときに入れるデータ。いつも同じものを作り、前の回・ほかの担当の回と比べられるようにする。
// worker/ のテスト(server-usage.worker.ts)でも動くため、Node.js の機能は使わない
import { DAY_MS, MINUTE_MS } from "#shared/time";
import { pick, randomFrom } from "../../../project/audit/scripts/random.ts";

// 数年使った Meep(.agents/project/criteria/performance.md の「large Meep」と同じ)のメモの数と、比べる相手の、使い始めた Meep のメモの数。
// 少ない方も、続きを何度か出す動きと、カードを200枚(「Many cards」)出した画面を測れる数にする
export const MANY = 10_000;
export const FEW = 200;

// 1つのメモの長さ(文字)。短いメモと長いメモが混ざり、平均が500になる
const LENGTHS = [40, 160, 500, 1300];
const WITH_IMAGE = 5; // 何件に1件、画像を付けるか
const CATEGORIES = 10;
const PER_TRASHED = 20; // 何件に1件、ゴミ箱と、削除の印だけの行を足すか
// ゴミ箱の期限。shared/memo.ts の TRASH_DAYS と同じ(あちらは、Node.js から直に読み込めないため、書き写す)
export const TRASH_DAYS = 30;
// 初めてゴミ箱の期限が来る日。この日から、続けて毎日期限が来る(少ないときも、10日の間、1件ずつ)
export const DAYS_TO_FIRST_EXPIRY = 2;
const OLDEST_TRASHED_DAYS = TRASH_DAYS - DAYS_TO_FIRST_EXPIRY;
// 本文を作る、漢字(小学校の1・2年で習うもの)と、その後に続くかな。でたらめに選んでつなぐと、意味は通らないが、本物の日本語と
// 同じくらいに縮む。全てのメモを1つにした応答は、gzip で 0.31 倍になり、本文を本物の文(百科事典・小説・短い例文)に替えると
// 0.32〜0.33 倍だった(2026-12-25)。1つの文を繰り返すと、ずっと小さくなってしまう
const KANJI = [
  ..."一右雨円王音下火花貝学気九休玉金空月犬見五口校左三山子四糸字耳七車手十出女小上森人水正生青夕石赤千川先早草足",
  ..."村大男竹中虫町天田土二日入年白八百文木本名目立力林六引羽雲園遠何科夏家歌画回会海絵外角楽活間丸岩顔汽記帰弓牛",
  ..."魚京強教近兄形計元言原戸古午後語工公広交光考行高黄合谷国黒今才細作算止市矢姉思紙寺自時室社弱首秋週春書少場色",
  ..."食心新親図数西声星晴切雪船線前組走多太体台地池知茶昼長鳥朝直通弟店点電刀冬当東答頭同道読内南肉馬売買麦半番父",
  ..."風分聞米歩母方北毎妹万明鳴毛門夜野友用曜来里理話",
];
const KANA =
  "を に は が の と で も から まで へ や して した する します しい って んで いた ける れる った な、 て、 が、 と、 ので、 たら、 のは には では という など だけ より ない たい".split(
    " ",
  );
const SENTENCE_ENDS = ["。", "。", "。\n"];
const LINK = "https://example.com/recipes/";

const id = (kind: number, i: number) =>
  `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
export const memoId = (i: number) => id(1, i);
export const categoryId = (i: number) => id(2, i);
export const imageId = (i: number) => id(3, i);
// これより後の番号は、dataOf が使わない
export const FIRST_NOT_USED = 1_000_000;

function bodyOf(i: number): string {
  const length = LENGTHS[i % LENGTHS.length];
  const random = randomFrom(i + 1); // 種は1以上
  let text = `メモ${i}\n${LINK}${i}\n`;
  while (text.length < length) {
    const words = 3 + Math.floor(random() * 5); // 1つの文に、3〜7個
    for (let n = 0; n < words; n++) text += pick(KANJI, random) + pick(KANA, random);
    text += pick(SENTENCE_ENDS, random);
  }
  return text.slice(0, length);
}

// ゴミ箱に入れてからの日数。古いものから1日に1件ずつ置き、今日入れたものまで来たら、また古いものから置く
const trashedDays = (i: number) => OLDEST_TRASHED_DAYS - (i % (OLDEST_TRASHED_DAYS + 1));

export type Row = Record<string, string | number | null>;

// memos 件のメモと、その20分の1ずつの、ゴミ箱のメモ・削除の印だけの行、カテゴリ。0番が一番新しい
export function dataOf(memos: number, now: number): { memos: Row[]; categories: Row[] } {
  const extra = Math.floor(memos / PER_TRASHED);
  const total = memos + extra * 2;
  const row = (i: number): Row => {
    const deleted = i >= memos + extra;
    const createdAt = now - (i + 1) * MINUTE_MS;
    const image = { id: imageId(i), width: 1600, height: 1200, type: "image/webp" };
    return {
      id: memoId(i),
      body: deleted ? "" : bodyOf(i),
      created_at: createdAt,
      updated_at: createdAt,
      trashed_at: i < memos ? null : now - trashedDays(i - memos) * DAY_MS,
      category_id: i % 2 === 0 ? categoryId((i / 2) % CATEGORIES) : null,
      images: JSON.stringify(i % WITH_IMAGE === 0 && !deleted ? [image] : []),
      deleted_at: deleted ? now : null,
      seq: CATEGORIES + total - i,
    };
  };
  const category = (i: number): Row => ({
    id: categoryId(i),
    name: `カテゴリ${i}`,
    position: i,
    created_at: now,
    updated_at: now,
    seq: i + 1,
  });
  return {
    memos: Array.from({ length: total }, (_, i) => row(i)),
    categories: Array.from({ length: CATEGORIES }, (_, i) => category(i)),
  };
}

// 1つの文で入れる行の数。値1つの上限(D1 の行と同じ2MB)に、一番長い本文でも余裕で収まる
const CHUNK = 200;

// 入れた後の、サーバの一番新しい番号(seq)
export const lastSeq = ({ memos, categories }: ReturnType<typeof dataOf>): number =>
  memos.length + categories.length;

// 前のデータを消してから入れる文と、その値。サインインした端末の行は残す
export function statementsFor(data: ReturnType<typeof dataOf>): [sql: string, value?: string][] {
  const insert = (table: "memos" | "categories"): [string, string][] => {
    const rows = data[table];
    const columns = Object.keys(rows[0]);
    const values = columns.map((name) => `json_extract(value, '$.${name}')`).join(", ");
    const sql = `INSERT INTO ${table} (${columns.join(", ")}) SELECT ${values} FROM json_each(?1)`;
    return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => [
      sql,
      JSON.stringify(rows.slice(i * CHUNK, (i + 1) * CHUNK)),
    ]);
  };
  return [
    ["DELETE FROM memos"],
    ["DELETE FROM categories"],
    ...insert("categories"),
    ...insert("memos"),
    [`UPDATE counters SET value = ${lastSeq(data)}`],
  ];
}
