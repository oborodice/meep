import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_IMAGES } from "#shared/image";
import { silenceErrors } from "#shared/test/console";
import { UUID } from "#shared/test/uuid";
import { gate } from "../../../test/gate";
import { imageFile, nameOf, resizeByName, resized } from "../../../test/images";
import { Attachments, isAttaching, MAX_FILE_NAME } from "./attachments.svelte";
import {
  ImageTooLargeError,
  resizeImage,
  UnreadableImageError,
  type ResizedImage,
} from "../resize";
import { quietPeriod } from "../../../test/wait";
import { flushSync, watch } from "../../../test/watch.svelte";

// 縮める処理は差し替える(本物で縮めることは、resize のブラウザのテストと、書く欄のテストで確かめている)
vi.mock("../resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../resize")>()),
  resizeImage: vi.fn(),
}));

function files(count: number, from = 1): File[] {
  return Array.from({ length: count }, (_, i) => imageFile(`${from + i}`));
}

// 溜めた画像の名前(中身の頭)
async function names(attachments: Attachments): Promise<string[]> {
  return Promise.all(attachments.images.map(nameOf));
}

// 縮め終わるのを、テストから進める形にする。finish(i) で、i 番目に縮め始めた画像を縮め終える
function resizeOnDemand() {
  const pending: (() => void)[] = [];
  vi.mocked(resizeImage).mockImplementation(
    (f) => new Promise<ResizedImage>((resolve) => pending.push(() => resolve(resizeByName(f)))),
  );
  return {
    started: () => pending.length,
    finish: (i: number) => pending[i](),
  };
}

beforeEach(() => {
  // ふだんは、ファイルの名前の縮めた画像をすぐ返す
  vi.mocked(resizeImage).mockReset();
  vi.mocked(resizeImage).mockImplementation(resizeByName);
});

// 上限を超えた分を付けなかったときの知らせ(n: 付けなかった枚数)
function overLimit(n: number): string {
  return `画像は1つのメモに${MAX_IMAGES}枚が上限です。超えた${n}枚は添付できませんでした。`;
}

it("端末に残しておいた画像を、ID のまま戻し、後から足せる。保存できなかったときは、名前なしで伝える", async () => {
  const attachments = new Attachments();
  attachments.restore([{ id: "i", ...resized("a") }]);
  await attachments.add([imageFile("b")]);
  expect(await names(attachments)).toEqual(["a", "b"]);
  expect(attachments.items[0].id).toBe("i");
  attachments.unsaved([attachments.images[0]]);
  expect(attachments.errors).toEqual([
    "画像: 端末に保存できなかったため、添付できませんでした。端末の空き容量を確認してください。",
  ]);
});

describe("足す", () => {
  it("選んだ順に溜め、続けて選ぶと後に足す", async () => {
    const attachments = new Attachments();
    await attachments.add([imageFile("a"), imageFile("b")]);
    await attachments.add([imageFile("c")]);
    expect(await names(attachments)).toEqual(["a", "b", "c"]);
    expect(attachments.errors).toEqual([]);
  });

  it("画像ごとに、空にした後も、ほかのメモの画像とも違う UUID を、ID として振る(メモに付いた後も使う。同じだと、端末にもうある画像として、保存されないため)", async () => {
    const attachments = new Attachments();
    await attachments.add([imageFile("a"), imageFile("b")]);
    const ids = attachments.images.map(({ id }) => id);
    attachments.clear();
    const others = new Attachments();
    for (const next of [attachments, others]) {
      await next.add([imageFile("a")]);
      ids.push(...next.images.map(({ id }) => id));
    }
    expect(ids).toEqual(Array(4).fill(expect.stringMatching(UUID)));
    expect(new Set(ids).size).toBe(4);
  });

  it("サムネイルの URL は、縮めたサムネイルから作る(大きい画像ではなく)", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const attachments = new Attachments();
    await attachments.add([imageFile("a")]);
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(await (createObjectURL.mock.calls[0][0] as Blob).text()).toBe("a-thumb");
    expect(attachments.items.map(({ url }) => url)).toEqual([
      createObjectURL.mock.results[0].value,
    ]);
  });

  it("1枚ずつ縮める(一度に縮めると、大きな写真でメモリが足りなくなるため)", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    const adding = attachments.add([imageFile("a"), imageFile("b")]);
    await vi.waitFor(() => expect(started()).toBe(1));
    // 1枚目を縮め終えるまで、2枚目に取りかからない
    await quietPeriod();
    expect(started()).toBe(1);
    finish(0);
    await vi.waitFor(() => expect(started()).toBe(2));
    finish(1);
    await adding;
    expect(await names(attachments)).toEqual(["a", "b"]);
  });

  it("縮めている間は「添付している途中」。縮め終えたら戻る", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    expect(attachments.attaching).toBe(false);
    const adding = attachments.add([imageFile("a")]);
    expect(attachments.attaching).toBe(true);
    await vi.waitFor(() => expect(started()).toBe(1));
    finish(0);
    await adding;
    expect(attachments.attaching).toBe(false);
  });

  it("1枚も選ばなかったら、何もしない(前の知らせも残す)", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    await attachments.add([imageFile("x.heic")]);
    await attachments.add([]);
    expect(attachments.errors).toEqual(["x.heic: 対応していない形式か、壊れたファイルです。"]);
  });
});

describe("付けられた枚数", () => {
  it("付けられなかった画像を除いて数え、空にした後も残し、次に足したら数え直す", async () => {
    const attachments = new Attachments();
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await attachments.add(files(3));
    expect(attachments.added).toBe(2);
    attachments.clear();
    expect(attachments.added).toBe(2);
    await attachments.add(files(1));
    expect(attachments.added).toBe(1);
  });

  it("縮めている途中に足した分も、合わせて数える", async () => {
    const attachments = new Attachments();
    await Promise.all([attachments.add(files(1)), attachments.add(files(2))]);
    expect(attachments.added).toBe(3);
  });

  it("上限の枚数を超えて、足さなかった分は、数えない", async () => {
    const attachments = new Attachments(() => MAX_IMAGES - 1);
    await attachments.add(files(3));
    expect(attachments.added).toBe(1);
  });

  it("すぐ付けるときは、縮めた画像を渡し、返ってきた、付けられた枚数を数える。続けて足した分も合わせる", async () => {
    const attachments = new Attachments();
    const attach = vi.fn<(images: ResizedImage[]) => Promise<number>>();
    attach.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    await Promise.all([attachments.add(files(3), attach), attachments.add(files(2, 4), attach)]);
    expect(attachments.added).toBe(3);
    const given = attach.mock.calls.map(([images]) => Promise.all(images.map(nameOf)));
    expect(await Promise.all(given)).toEqual([
      ["1", "2", "3"],
      ["4", "5"],
    ]);
  });

  it("すぐ付けるときは、付け終えてから、添付し終えたことにする(終えたときに、枚数が決まっているように)", async () => {
    const attachments = new Attachments();
    const { opened, open } = gate();
    const attach = vi.fn(() => opened.then(() => 1));
    const adding = attachments.add(files(1), attach);
    await vi.waitFor(() => expect(attach).toHaveBeenCalledOnce());
    expect([attachments.attaching, isAttaching(), attachments.added]).toEqual([true, true, 0]);
    open();
    await adding;
    expect([attachments.attaching, isAttaching(), attachments.added]).toEqual([false, false, 1]);
  });

  it("1枚も縮められなかったら、付ける処理は呼ばない", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    const attach = vi.fn(async () => 0);
    await attachments.add(files(1), attach);
    expect(attach).not.toHaveBeenCalled();
    expect(attachments.added).toBe(0);
  });

  it("端末に残しておいた画像は、数えない", () => {
    const attachments = new Attachments();
    attachments.restore([{ id: "i", ...resized("a") }]);
    expect(attachments.added).toBe(0);
  });
});

// 縮めている途中にも、次の画像が来る(選ぶ・貼り付ける等)
describe("縮めている途中に足す", () => {
  it("前の画像を縮め終えてから縮め、来た順に溜める", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    const first = attachments.add([imageFile("a")]);
    const second = attachments.add([imageFile("b")]);
    await vi.waitFor(() => expect(started()).toBe(1));
    finish(0);
    await first;
    await vi.waitFor(() => expect(started()).toBe(2));
    finish(1);
    await second;
    expect(await names(attachments)).toEqual(["a", "b"]);
  });

  it("全部を縮め終えるまで「添付している途中」のまま", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    const first = attachments.add([imageFile("a")]);
    const second = attachments.add([imageFile("b")]);
    await vi.waitFor(() => expect(started()).toBe(1));
    finish(0);
    await first;
    expect(attachments.attaching).toBe(true);
    await vi.waitFor(() => expect(started()).toBe(2));
    finish(1);
    await second;
    expect(attachments.attaching).toBe(false);
  });

  it("残りの枚数は、縮め始めるときに数える(上限を超えて溜めない)", async () => {
    const attachments = new Attachments();
    const first = attachments.add(files(MAX_IMAGES - 1));
    const second = attachments.add(files(2, 100));
    await Promise.all([first, second]);
    expect(attachments.items).toHaveLength(MAX_IMAGES);
    expect(attachments.errors).toEqual([overLimit(1)]);
  });

  it("前の知らせを消さず、後に足す", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    // 前の呼び出しの1枚目は読めず、2枚目を縮めている途中に、次が来る
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const first = attachments.add([imageFile("x"), imageFile("a")]);
    await vi.waitFor(() => expect(started()).toBe(1));
    expect(attachments.errors).toEqual(["x: 対応していない形式か、壊れたファイルです。"]);

    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const second = attachments.add([imageFile("y")]);
    expect(attachments.errors).toEqual(["x: 対応していない形式か、壊れたファイルです。"]);
    finish(0);
    await Promise.all([first, second]);
    expect(attachments.errors).toEqual([
      "x: 対応していない形式か、壊れたファイルです。",
      "y: 対応していない形式か、壊れたファイルです。",
    ]);
  });

  it("上限を超えた知らせも、前の知らせを消さずに後に足す", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments(() => MAX_IMAGES - 1);
    await Promise.all([
      attachments.add([imageFile("x")]),
      attachments.add([imageFile("a"), imageFile("b")]),
    ]);
    expect(attachments.errors).toEqual([
      "x: 対応していない形式か、壊れたファイルです。",
      overLimit(1),
    ]);
  });

  it("前の画像で思わぬ失敗をしても、次は縮める", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new Error("boom"));
    silenceErrors();
    const attachments = new Attachments();
    await Promise.all([attachments.add([imageFile("x")]), attachments.add([imageFile("a")])]);
    expect(await names(attachments)).toEqual(["a"]);
  });
});

describe(`上限(${MAX_IMAGES}枚)`, () => {
  it("超えた分は足さずに、そう伝え、上限に達したら選べない", async () => {
    const attachments = new Attachments();
    const chosen = files(MAX_IMAGES + 2);
    await attachments.add(chosen);
    expect(await names(attachments)).toEqual(chosen.slice(0, MAX_IMAGES).map(({ name }) => name));
    expect(attachments.errors).toEqual([overLimit(2)]);
    expect(attachments.canPick).toBe(false);
  });

  it("もう付けた枚数を引いた残りで数える", async () => {
    const attachments = new Attachments();
    await attachments.add(files(8));
    await attachments.add(files(4, 9));
    expect(await names(attachments)).toEqual(files(MAX_IMAGES).map(({ name }) => name));
    expect(attachments.errors).toEqual([overLimit(2)]);
  });

  it("メモにもう付いている枚数も合わせて数える(カードで付け足すとき)", async () => {
    const attachments = new Attachments(() => 8);
    await attachments.add(files(4));
    expect(await names(attachments)).toEqual(["1", "2"]);
    expect(attachments.errors).toEqual([overLimit(2)]);
    expect(attachments.canPick).toBe(false);
  });

  it("もう付いている枚数が上限を超えていても(ほかの端末で付けた等)、付けずにそう伝える", async () => {
    const attachments = new Attachments(() => MAX_IMAGES + 1);
    expect(attachments.canPick).toBe(false);
    await attachments.add(files(1));
    expect(attachments.images).toEqual([]);
    expect(attachments.errors).toEqual([overLimit(1)]);
  });

  it("付いている枚数は、その都度数える(外して減れば、また選べる)", () => {
    let attached = MAX_IMAGES;
    const attachments = new Attachments(() => attached);
    expect(attachments.canPick).toBe(false);
    attached -= 1;
    expect(attachments.canPick).toBe(true);
  });

  it("縮めている間も、待っている分と合わせて上限に達するまでは、続けて選べる。縮め終えた画像を外せば、また選べる", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments(() => MAX_IMAGES - 3);
    void attachments.add(files(2));
    expect(attachments.canPick).toBe(true);
    void attachments.add(files(1));
    expect(attachments.canPick).toBe(false);
    await vi.waitFor(() => expect(started()).toBe(1));
    finish(0);
    await vi.waitFor(() => expect(started()).toBe(2));
    expect(attachments.canPick).toBe(false);
    attachments.remove(0);
    expect(attachments.canPick).toBe(true);
    finish(1);
    await vi.waitFor(() => expect(started()).toBe(3));
    finish(2);
    await attachments.settled();
  });

  it("上限に達していて選べないことを伝える。もう出ている上限の知らせには重ねず、ほかの知らせは残す", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments(() => MAX_IMAGES - 1);
    await attachments.add([imageFile("x")]);
    attachments.noRoom();
    attachments.noRoom();
    expect(attachments.errors).toEqual([
      "x: 対応していない形式か、壊れたファイルです。",
      `画像は1つのメモに${MAX_IMAGES}枚が上限です。`,
    ]);
  });

  it("超えた分を付けなかった知らせが出ていれば、選べないことは重ねて伝えない", () => {
    const attachments = new Attachments();
    attachments.leftOut(3);
    attachments.memoGone(true);
    const before = [...attachments.errors];
    expect(before[0]).toBe(overLimit(3));
    attachments.noRoom();
    expect(attachments.errors).toEqual(before);
  });

  it("取り出した後に超えたと分かった枚数も、同じ文で伝える。超えていなければ、伝えない", () => {
    const attachments = new Attachments();
    attachments.leftOut(0);
    expect(attachments.errors).toEqual([]);
    attachments.leftOut(3);
    expect(attachments.errors).toEqual([overLimit(3)]);
  });

  it("上限ちょうどなら、伝えない", async () => {
    const attachments = new Attachments();
    await attachments.add(files(MAX_IMAGES));
    expect(attachments.images).toHaveLength(MAX_IMAGES);
    expect(attachments.errors).toEqual([]);
  });
});

// 枠の出し方は、書く欄とカードのテストで確かめている
describe("縮め終えるのを待っている枚数(空けておく場所)", () => {
  const counts = ({ items, waiting }: Attachments) => [items.length, waiting];

  it("選んですぐ全部を数え、縮め終えた分から減らす。読めなかった分も減らす", async () => {
    const { started, finish } = resizeOnDemand();
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    const adding = attachments.add(files(3));
    expect(counts(attachments)).toEqual([0, 3]);
    await vi.waitFor(() => expect(started()).toBe(1));
    expect(counts(attachments)).toEqual([0, 2]);
    finish(0);
    await vi.waitFor(() => expect(started()).toBe(2));
    expect(counts(attachments)).toEqual([1, 1]);
    finish(1);
    await adding;
    expect(counts(attachments)).toEqual([2, 0]);
  });

  it("上限を超える分は、続けて足したときも数えず、縮め終えた後に残さない", async () => {
    const attachments = new Attachments(() => 1);
    void attachments.add(files(MAX_IMAGES - 3));
    const adding = attachments.add(files(4));
    expect(counts(attachments)).toEqual([0, MAX_IMAGES - 1]);
    await adding;
    attachments.remove(0);
    expect(counts(attachments)).toEqual([MAX_IMAGES - 2, 0]);
  });

  it("縮め終えた画像も合わせて、上限までにする", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    void attachments.add(files(2));
    const adding = attachments.add(files(MAX_IMAGES));
    for (let i = 0; i < MAX_IMAGES; i++) {
      await vi.waitFor(() => expect(started()).toBe(i + 1));
      expect(counts(attachments)).toEqual([i, MAX_IMAGES - i]);
      finish(i);
    }
    await adding;
    expect(counts(attachments)).toEqual([MAX_IMAGES, 0]);
  });

  it("前の画像が読めずに空いた所には、上限を超えていた分を数える", async () => {
    const { started, finish } = resizeOnDemand();
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments(() => MAX_IMAGES - 1);
    void attachments.add(files(1));
    const adding = attachments.add(files(1));
    expect(attachments.waiting).toBe(1);
    await vi.waitFor(() => expect(started()).toBe(1));
    expect(attachments.waiting).toBe(1);
    finish(0);
    await adding;
    expect(counts(attachments)).toEqual([1, 0]);
  });
});

describe("付けられない画像", () => {
  it.each([
    ["ちょうど上限の長さの名前は、そのまま", "あ".repeat(MAX_FILE_NAME)],
    [
      "それより長い名前は、間を「…」にし、終わりの番号と種類を残して",
      "あ".repeat(MAX_FILE_NAME) + "12.png",
    ],
  ])("%s伝える(端末に保存できなかったときも)", async (_, name) => {
    const shown =
      name.length > MAX_FILE_NAME ? `${"あ".repeat(MAX_FILE_NAME - 11)}…ああああ12.png` : name;
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    await attachments.add([imageFile(name), imageFile(name)]);
    attachments.unsaved(attachments.images);
    expect(attachments.errors.map((message) => message.split(": ")[0])).toEqual([shown, shown]);
  });

  it.each([
    ["2つの符号で1文字の絵文字", "😀"],
    ["いくつもの絵文字をつないだ家族", "👨‍👩‍👧"],
    ["濁点が別の符号の文字(Mac のファイルの名前)", "か\u3099"],
  ])("長い名前を縮めるとき、%sも1文字と数え、途中で切らない", async (_, letter) => {
    vi.mocked(resizeImage).mockRejectedValue(new UnreadableImageError());
    const attachments = new Attachments();
    const [exact, longer] = [MAX_FILE_NAME, MAX_FILE_NAME + 1].map((n) => letter.repeat(n));
    await attachments.add([imageFile(exact), imageFile(longer)]);
    expect(attachments.errors.map((message) => message.split(": ")[0])).toEqual([
      exact,
      `${letter.repeat(MAX_FILE_NAME - 11)}…${letter.repeat(10)}`,
    ]);
  });

  it.each([
    ["読めない画像", new UnreadableImageError(), "対応していない形式か、壊れたファイルです。"],
    [
      "縮めても大きすぎる画像",
      new ImageTooLargeError("large"),
      "ファイルサイズが上限を超えるため、添付できません。",
    ],
  ])("%sは足さずに、名前を添えて伝え、ほかの画像は足す", async (_, error, message) => {
    vi.mocked(resizeImage).mockRejectedValueOnce(error);
    const attachments = new Attachments();
    await attachments.add([imageFile("x"), imageFile("a")]);
    expect(await names(attachments)).toEqual(["a"]);
    expect(attachments.errors).toEqual([`x: ${message}`]);
  });

  it("思わぬ失敗は、付けられなかったと伝え、記録する", async () => {
    const error = silenceErrors();
    const failure = new Error("unexpected");
    vi.mocked(resizeImage).mockRejectedValueOnce(failure);
    const attachments = new Attachments();
    await attachments.add([imageFile("x")]);
    expect(attachments.errors).toEqual(["x: 添付できませんでした。"]);
    expect(error).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("知らせは、次に選んだとき・空にしたときに消す", async () => {
    const attachments = new Attachments();
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await attachments.add([imageFile("x")]);
    await attachments.add([imageFile("a")]);
    expect(attachments.errors).toEqual([]);

    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await attachments.add([imageFile("x")]);
    attachments.clear();
    expect(attachments.errors).toEqual([]);
  });
});

describe("端末に保存できなかった画像", () => {
  const unsaved = (name: string) =>
    `${name}: 端末に保存できなかったため、添付できませんでした。端末の空き容量を確認してください。`;

  it("空にした後でも、元のファイルの名前を添えて伝える(保存できなかったと分かるのは、メモに付けた後のため)", async () => {
    const attachments = new Attachments();
    await attachments.add([imageFile("a"), imageFile("b"), imageFile("c")]);
    const [a, , c] = attachments.images;
    attachments.clear();
    attachments.unsaved([a, c]);
    expect(attachments.errors).toEqual([unsaved("a"), unsaved("c")]);
  });

  it("書きかけの画像は、付いたまま、保存できるか外すまで、何枚目かを1つにまとめて、ほかの知らせと一緒に伝える", async () => {
    const attachments = new Attachments();
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await attachments.add(["x", "a", "b", "c"].map((name) => imageFile(name)));
    const [a, , c] = attachments.items;
    const watched = watch(() => attachments.errors);
    const broken = "x: 対応していない形式か、壊れたファイルです。";
    const notSaved = (positions: string) =>
      `${positions}枚目の画像: 端末に保存できていません。端末の空き容量を確認してください。`;
    for (const { id } of [a, c]) attachments.setSaveFailed(id, true);
    flushSync();
    expect(watched.at(-1)).toEqual([broken, notSaved("1・3")]);
    attachments.setSaveFailed(a.id, false);
    flushSync();
    expect(watched.at(-1)).toEqual([broken, notSaved("3")]);
    attachments.remove(2);
    flushSync();
    expect(watched.at(-1)).toEqual([broken]);
    expect(await names(attachments)).toEqual(["a", "b"]);
  });

  it("書きかけの画像を保存できていないことは、続けて縮めている画像を添付し終えてから伝える", async () => {
    const attachments = new Attachments();
    await attachments.add([imageFile("a")]);
    const resizing = gate();
    vi.mocked(resizeImage).mockImplementationOnce(async (file) => {
      await resizing.opened;
      return resizeByName(file);
    });
    const adding = attachments.add([imageFile("b")]);
    attachments.setSaveFailed(attachments.items[0].id, true);
    expect(attachments.errors).toEqual([]);
    resizing.open();
    await adding;
    expect(attachments.errors).toHaveLength(1);
  });
});

describe("外す・空にする", () => {
  // 作った URL を覚え、片付けた URL を見張る
  function watchUrls() {
    const created: string[] = [];
    const createObjectURL = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const url = createObjectURL(blob);
      created.push(url);
      return url;
    });
    return { created, revoked: vi.spyOn(URL, "revokeObjectURL") };
  }

  it("外すと、その画像を除き、その URL を片付ける", async () => {
    const { created, revoked } = watchUrls();
    const attachments = new Attachments();
    await attachments.add([imageFile("a"), imageFile("b"), imageFile("c")]);
    attachments.remove(1);
    expect(await names(attachments)).toEqual(["a", "c"]);
    expect(revoked.mock.calls).toEqual([[created[1]]]);
  });

  it("空にすると、すべて除き、すべての URL を片付ける。その後も足せる", async () => {
    const { created, revoked } = watchUrls();
    const attachments = new Attachments();
    await attachments.add([imageFile("a"), imageFile("b")]);
    attachments.clear();
    expect(attachments.items).toEqual([]);
    expect(revoked.mock.calls).toEqual([[created[0]], [created[1]]]);

    await attachments.add([imageFile("c")]);
    expect(await names(attachments)).toEqual(["c"]);
  });

  it("すぐ付けるときは、選んだ順に渡して空にし、URL を片付ける。知らせは残す", async () => {
    const { created, revoked } = watchUrls();
    vi.mocked(resizeImage).mockImplementation(async (f) => {
      if ((f as File).name === "bad") throw new UnreadableImageError();
      return resizeByName(f);
    });
    const attachments = new Attachments();
    let given: readonly ResizedImage[] = [];
    await attachments.add([imageFile("a"), imageFile("bad"), imageFile("b")], async (images) => {
      given = images;
      return images.length;
    });
    expect(await Promise.all(given.map(({ large }) => large.text()))).toEqual([
      "a-large",
      "b-large",
    ]);
    expect(attachments.items).toEqual([]);
    expect(revoked.mock.calls).toEqual([[created[0]], [created[1]]]);
    expect(attachments.errors).toEqual(["bad: 対応していない形式か、壊れたファイルです。"]);
  });
});

describe("出していた画面が消えた後(カードが消えた・空の書きかけを片付けた)", () => {
  const tell = vi.fn<(message: string) => void>();

  it("縮めている途中の画像も、順番を待つ画像も、縮め終えて溜める(書きかけに残せるように)", async () => {
    const { started, finish } = resizeOnDemand();
    const attachments = new Attachments();
    const first = attachments.add([imageFile("a"), imageFile("b")]);
    const second = attachments.add([imageFile("c")]);
    await vi.waitFor(() => expect(started()).toBe(1));
    attachments.leaveScreen(tell);
    for (const i of [0, 1, 2]) {
      await vi.waitFor(() => expect(started()).toBe(i + 1));
      finish(i);
    }
    await Promise.all([first, second]);
    expect(await names(attachments)).toEqual(["a", "b", "c"]);
  });

  it("付けられなかったことは、渡された伝え方で1つずつ伝え、カード・書く欄の知らせには残さない", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    const adding = attachments.add([imageFile("x"), imageFile("a")]);
    attachments.leaveScreen(tell);
    await adding;
    attachments.unsaved(attachments.images);
    expect(tell.mock.calls).toEqual([
      ["x: 対応していない形式か、壊れたファイルです。"],
      ["a: 端末に保存できなかったため、添付できませんでした。端末の空き容量を確認してください。"],
    ]);
    expect(attachments.errors).toEqual([]);
  });

  it("画面が消える前に見せた知らせは、忘れる", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    const attachments = new Attachments();
    await attachments.add([imageFile("x")]);
    attachments.leaveScreen(tell);
    expect(attachments.errors).toEqual([]);
    expect(tell).not.toHaveBeenCalled();
  });

  it("また画面ができたら、知らせは、その画面に出す", () => {
    const attachments = new Attachments();
    expect(attachments.onScreen).toBe(true);
    attachments.leaveScreen(tell);
    expect(attachments.onScreen).toBe(false);
    attachments.enterScreen();
    expect(attachments.onScreen).toBe(true);
    attachments.leftOut(1);
    expect(tell).not.toHaveBeenCalled();
    expect(attachments.errors).toEqual([overLimit(1)]);
  });

  it("また画面ができて、メモがまた消えたら(戻してから、また削除した)、もう一度伝える", () => {
    const attachments = new Attachments();
    attachments.leaveScreen(tell);
    attachments.memoGone(true);
    attachments.enterScreen();
    attachments.leaveScreen(tell);
    attachments.memoGone(true);
    expect(tell).toHaveBeenCalledTimes(2);
  });
});

it("今までに来た画像を縮め終えるまで待てる。待ち終えたときは、足した側の処理も済んでいる", async () => {
  const { started, finish } = resizeOnDemand();
  const attachments = new Attachments();
  const done: string[] = [];
  void attachments.add([imageFile("a")]);
  void attachments.add([imageFile("b")]).then(() => done.push("足した側"));
  const settled = attachments.settled().then(() => done.push("待った側"));
  await vi.waitFor(() => expect(started()).toBe(1));
  finish(0);
  await vi.waitFor(() => expect(started()).toBe(2));
  expect(done).toEqual([]);
  finish(1);
  await settled;
  expect(done).toEqual(["足した側", "待った側"]);
});

it("付けるメモが、縮めている間に消えたことを、1度だけ伝える", () => {
  const attachments = new Attachments();
  attachments.memoGone(true);
  attachments.memoGone(true);
  expect(attachments.errors).toEqual(["添付が終わる前に、メモがゴミ箱に移動されました。"]);
  const deleted = new Attachments();
  deleted.memoGone(false);
  expect(deleted.errors).toEqual(["添付が終わる前に、メモが完全に削除されました。"]);
});

it("添付している途中の画像があるかは、書く欄とカードの全てを合わせて答える", async () => {
  const { started, finish } = resizeOnDemand();
  const adding = ["a", "b"].map((name) => new Attachments().add([imageFile(name)]));
  await vi.waitFor(() => expect(started()).toBe(2));
  finish(0);
  await adding[0];
  expect(isAttaching()).toBe(true);
  finish(1);
  await adding[1];
  expect(isAttaching()).toBe(false);
});
