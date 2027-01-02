import { expect, it, onTestFinished } from "vitest";
import { expectCollected } from "../../../../test/chromium";
import { nextFrame } from "../../../../test/frame";
import {
  INSET,
  laidOutCopies,
  LINE,
  measuredTextarea,
  PADDING,
  textPosition,
} from "../../../../test/measured-textarea";
import { followTextLayout, textPositions } from "./text-position";

// 見える行は既定で10行(スクロールしないように)
function textarea(value: string, rows = 10): HTMLTextAreaElement {
  return measuredTextarea(value, { rows });
}

// 測った位置から数えた、最初の文字から最後の文字までの行の数
function measuredLines(input: HTMLTextAreaElement): number {
  const last = input.value.length - 1;
  return (textPosition(input, last).top - textPosition(input, 0).top) / LINE + 1;
}

// 入力欄が自分で並べた、中身の行の数(scrollHeight は、上下の余白を含む)
function textareaLines(input: HTMLTextAreaElement): number {
  return (input.scrollHeight - PADDING * 2) / LINE;
}

// value を入れた入力欄と、同じ本文を入れて、その文字の並び方を写し続ける要素。
// rows を1にすると、入力欄の scrollHeight が中身の高さになり、要素の高さと比べられる。
// style は、入力欄だけに付ける。stop で、写すのをやめる
function followedTextarea(value: string, rows?: number, style?: Partial<CSSStyleDeclaration>) {
  const input = textarea(value, rows);
  Object.assign(input.style, style);
  const copy = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => copy.remove());
  Object.assign(copy.style, { whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  copy.textContent = value;
  const stop = followTextLayout(input, copy);
  onTestFinished(stop);
  return { input, copy, stop };
}

// このファイルの最初に置く。大きさの見張りは、最初の followTextLayout で1度だけ作るため、後ろに置くと、
// その見張りが入力欄を持ち続けても失敗しない
it("followTextLayout は、やめた入力欄を、ほかの入力欄に付いていく間も、メモリに残さない", async () => {
  const follow = (input: HTMLTextAreaElement) =>
    followTextLayout(input, document.createElement("div"));
  // 入力欄を持つものを、テストの側に残さない(textarea() は、片付けるために持ち続ける)
  const gone = (() => {
    const input = document.createElement("textarea");
    const stop = follow(input);
    onTestFinished(follow(textarea("残る")));
    stop();
    return new WeakRef(input);
  })();
  await expectCollected(gone);
});

it("1行目の先頭は、枠と余白の内側から始まる", () => {
  expect(textPosition(textarea("あい"), 0).left).toBe(INSET);
});

it("上端と高さは、文字の箱のもの(行の上下の隙間を除き、行の中に収まる)", () => {
  const { top, height } = textPosition(textarea("あい"), 0);
  expect(height).toBeLessThan(LINE);
  expect(top).toBeGreaterThan(INSET);
  expect(top + height).toBeLessThan(INSET + LINE);
});

it("改行の後の文字は、1行下の左端", () => {
  const input = textarea("あ\nい");
  const first = textPosition(input, 0);
  expect(textPosition(input, 2)).toEqual({ ...first, top: first.top + LINE });
});

it("文字の後ろ(本文の終わり)も、最後の文字と同じ行の、その右を測る(行の右の端近くでも。入力欄のカーソルと同じ)", () => {
  // 1行目に「見て 」、2行目に URL が右の端近くまで並ぶ
  const value = "見て https://example.com";
  const input = textarea(value);
  const last = textPosition(input, value.length - 1);
  const end = textPosition(input, value.length);
  expect(end.top).toBe(last.top);
  expect(end.left).toBeGreaterThan(last.left);
});

it("長い行は、入力欄と同じ所で折り返す(最後の文字が、入力欄の中身の最後の行にある)", () => {
  const input = textarea("あ".repeat(40), 1);
  expect(measuredLines(input)).toBe(textareaLines(input));
  expect(measuredLines(input)).toBeGreaterThan(1);
});

it("折り返した次の文字は、左端から始まる", () => {
  const input = textarea("あ".repeat(40));
  const tops = Array.from({ length: 40 }, (_, index) => textPosition(input, index).top);
  const wrapped = tops.findIndex((top) => top > tops[0]);
  expect(wrapped).toBeGreaterThan(0);
  expect(textPosition(input, wrapped).left).toBe(INSET);
});

it("長いURLは、入力欄と同じ所で、語の途中から折り返す", () => {
  const url = `https://example.com/${"a".repeat(60)}`;
  const input = textarea(url, 1);
  expect(measuredLines(input)).toBe(textareaLines(input));
  expect(measuredLines(input)).toBeGreaterThan(1);
});

it.each([
  ["本文の終わりの行", ""],
  ["後ろに改行が続く行", "\n次の行"],
])("行に収まらない英単語は、先頭の文字も、語の残りと一緒に次の行の左端へ送る(%s)", (_, after) => {
  const value = `${"a".repeat(8)} ${"b".repeat(10)}${after}`;
  const input = textarea(value);
  const head = textPosition(input, value.indexOf("b"));
  expect(head.top).toBe(textPosition(input, 0).top + LINE);
  expect(head.left).toBe(INSET);
  expect(textPosition(input, value.lastIndexOf("b")).top).toBe(head.top);
});

it("入力欄をスクロールした分だけ、上にずらす", () => {
  const input = textarea("1\n2\n3\n4", 1);
  const before = textPosition(input, 6);
  input.scrollTop = LINE;
  expect(input.scrollTop).toBe(LINE);
  expect(textPosition(input, 6).top).toBe(before.top - LINE);
});

it("いくつも一度に測っても、1つずつ測ったのと同じ位置を、渡した順に返す(同じ所・改行・本文の終わりがあっても)", () => {
  const value = `あ\n${"い".repeat(20)}\nうえ`;
  const input = textarea(value);
  const indexes = [3, value.length, value.indexOf("う"), 1, 3, value.indexOf("う") - 1, 0];
  expect(textPositions(input, ...indexes)).toEqual(
    indexes.map((index) => textPosition(input, index)),
  );
});

it("ちょうどいっぱいの行の終わりは、次の行ではなく、その行にある", () => {
  const input = textarea("あ".repeat(9));
  expect(textPosition(input, 9).top).toBe(textPosition(input, 0).top);
});

it("行に収まらない空白の後の改行も、空白と同じ行にある", () => {
  const line = `${"あ".repeat(9)}  `;
  const input = textarea(`${line}\n次`);
  expect(textPosition(input, line.length).top).toBe(textPosition(input, 0).top);
});

it("測る所の行より後は写さず、いくつ測っても1度しか並べない(長い本文で打つのが遅くならないように)", async () => {
  const input = textarea("1行目\n2行目\n3行目");
  const copies = await laidOutCopies(() => textPositions(input, 0, 5));
  expect(copies).toEqual(["1行目\n2行目\n"]);
});

it("測った後に、見えない複製を残さない", () => {
  const input = textarea("あい");
  const count = document.body.childElementCount;
  textPosition(input, 1);
  expect(document.body.childElementCount).toBe(count);
});

it("followTextLayout で設定を写した要素は、入力欄と同じ所で折り返す(URL の下線の層に使う)", () => {
  const { input, copy } = followedTextarea("あ".repeat(20), 1);
  expect(copy.scrollHeight).toBe(input.scrollHeight);
  expect(textareaLines(input)).toBe(3);
});

// 周りにはない設定を、入力欄だけに付ける。周りと同じ値では、写し忘れても、受け継いだ値で合ってしまう。
// 本文は、写し忘れると、行の数が変わるもの。
// ここに挙げないもの: 枠の上下の幅(下のどの組でも、高さに表れる)と、ほかのテストで分かるもの。
// 分からないまま残るもの: fontStyle(斜体にしても字の幅が同じフォントがある)と borderStyle(大きさに表れない)
it.each<[keyof CSSStyleDeclaration, string, string]>([
  ["boxSizing", "content-box", "あ".repeat(10)],
  ["borderLeftWidth", "60px", "あ".repeat(9)],
  ["borderRightWidth", "60px", "あ".repeat(9)],
  ["paddingRight", "60px", "あ".repeat(9)],
  ["fontFamily", "monospace", "i".repeat(60)],
  ["fontFeatureSettings", '"kern" 0', "AV".repeat(60)],
  ["fontVariant", "small-caps", "l".repeat(60)],
  ["fontWeight", "900", "i".repeat(200)],
  ["letterSpacing", "10px", "あ".repeat(15)],
  ["tabSize", "16", "\tあ".repeat(6)],
  ["textIndent", "100px", "あ".repeat(9)],
  ["textTransform", "uppercase", "l".repeat(60)],
  ["wordBreak", "break-all", `${"a".repeat(9)} `.repeat(4)],
  ["wordSpacing", "50px", "a ".repeat(9)],
])(
  "入力欄だけに付けた %s も写し、写した要素は、枠と余白を含めて同じ高さになる",
  (name, value, text) => {
    const { input, copy } = followedTextarea(text, 1, { [name]: value });
    const borders = input.offsetHeight - input.clientHeight;
    expect(copy.offsetHeight).toBe(input.scrollHeight + borders);
  },
);

it("いくつもの入力欄の幅が一度に変わっても、写した要素は、どれも自分の入力欄と同じ幅になる", async () => {
  const pairs = ["あ", "い"].map((value) => followedTextarea(value));
  const widths = [150, 170];
  pairs.forEach(({ input }, i) => (input.style.width = `${widths[i]}px`));
  await expect.poll(() => pairs.map(({ copy }) => copy.offsetWidth)).toEqual(widths);
});

it("1つの入力欄をやめた後に文字の間が変わっても、残りの写した要素は、どれも自分の入力欄と同じ所で折り返す(入力欄の大きさが変わらなくても)", async () => {
  const [gone, ...rest] = ["あ", "い", "う"].map((char) => followedTextarea(char.repeat(15), 1));
  // 大きさの見張りが始めに1度写し直すのを済ませておく(その写し直しで、たまたま合うことがないように)
  await nextFrame();
  gone.stop();
  // 1行に入る文字が9文字から6文字に減り、2行が3行になる
  document.body.style.letterSpacing = "10px";
  onTestFinished(() => void document.body.style.removeProperty("letter-spacing"));
  expect(rest.map(({ input }) => textareaLines(input))).toEqual([3, 3]);
  await expect
    .poll(() => rest.map(({ copy }) => copy.scrollHeight))
    .toEqual(rest.map(({ input }) => input.scrollHeight));
});
