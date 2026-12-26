import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { contrastWithBackground, isErrorColor } from "../../test/color";
import { noticeBox } from "../../test/notice";
import { leadingWarning } from "../../test/warning";
import { reloadPage } from "../reload";
import SyncStatus, { focusableUpdateButton } from "./SyncStatus.svelte";

// 同期の状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeSyncStatus はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
// 本当に読み込み直すと、テストの画面ごと読み込み直すため
vi.mock("../reload", () => ({ reloadPage: vi.fn() }));

// 読み上げの囲みは2つ。急ぎの知らせはすぐ読む囲み(alert)に、ふだんの知らせは控えめな囲み(status)に入れる
const calm = page.getByRole("status");
const urgent = page.getByRole("alert");
// 出ている知らせ(どちらかの囲みの中)
const notice = calm.or(urgent).filter({ hasText: /\S/ });

// 知らせを出していない(どちらの囲みも空)
async function expectNoNotice() {
  await expect.element(calm).toBeEmptyDOMElement();
  await expect.element(urgent).toBeEmptyDOMElement();
}

// 知らせの文(色を測る所)
const text = () => notice.element().querySelector("span")!;

// 知らせの文字が赤か。知らせが出てから測る
async function isRed(): Promise<boolean> {
  await expect.element(notice).toBeInTheDocument();
  return isErrorColor(text());
}

beforeEach(() => {
  resetSyncStatus();
});

it.each([
  ["オフラインでも", { online: false }],
  ["送れていなくても", { failing: true }],
])("送信待ちがなければ、%s出さない", async (_, state) => {
  Object.assign(fakeSyncStatus, state);
  await render(SyncStatus);
  await expectNoNotice();
});

it("オフラインなら、送れていなくても、つながったら送ると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, online: false, failing: true });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ2件は、オンラインに復帰したら送信します。");
});

it("つながっていて送れていないなら、送り直していると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, failing: true });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("未送信のメモが2件あります。自動で再送信しています。");
});

it("つながっていて送れているなら、送信待ちがあっても出さない(送っている途中で、すぐ終わるため)", async () => {
  fakeSyncStatus.pending = 2;
  await render(SyncStatus);
  await expectNoNotice();
});

it("状態が変わったら、文言も変える", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, online: false });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。");
  fakeSyncStatus.pending = 3;
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ3件は、オンラインに復帰したら送信します。");
  Object.assign(fakeSyncStatus, { online: true, failing: true });
  await expect
    .element(notice)
    .toHaveTextContent("未送信のメモが3件あります。自動で再送信しています。");
});

it.each([
  ["オフラインでも", { online: false }],
  ["送れていなくても", { failing: true }],
  ["つながっていて送れていても", {}],
])("送信待ちが1日より長く残っていたら、%s、通信を確かめるよう赤で伝える", async (_, state) => {
  Object.assign(fakeSyncStatus, { pending: 2, stale: true, ...state });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("未送信のメモが2件、1日以上残っています。通信の状態を確認してください。");
  expect(await isRed()).toBe(true);
});

it.each([
  ["送信待ちがなくても控えめに", {}, false],
  ["送れていない知らせより先に、控えめに", { pending: 2, failing: true }, false],
  ["オフラインの知らせより先に、控えめに", { pending: 2, online: false }, false],
  ["同期できなかった結果より先に、控えめに", { result: "failed" }, false],
  ["送信待ちが1日より長く残っていたら赤で", { pending: 2, stale: true }, true],
])(
  "ほかのタブを長く待っていたら、%s、そのタブを表示するか閉じるよう伝える",
  async (_, state, red) => {
    Object.assign(fakeSyncStatus, { waitingLong: true, ...state });
    await render(SyncStatus);
    await expect
      .element(red ? urgent : calm)
      .toHaveTextContent(
        "同期に時間がかかっています。ほかのタブでも開いているときは、そのタブを表示するか閉じてください。",
      );
    expect(await isRed()).toBe(red);
  },
);

it("ほかのタブを長く待っていても、端末に保存できなかったことを先に伝える", async () => {
  Object.assign(fakeSyncStatus, { waitingLong: true, saveFailed: true });
  await render(SyncStatus);
  await expect
    .element(urgent)
    .toHaveTextContent("この端末に保存できませんでした。端末の空き容量を確認してください。");
});

describe("送信待ちが画像だけのとき(メモを送った後に、画像を積み直したとき)", () => {
  it.each([
    [
      "1日より長く残っていたら、赤で",
      { stale: true },
      "未送信の画像が、1日以上残っています。通信の状態を確認してください。",
    ],
    [
      "オフラインなら",
      { online: false },
      "オフラインです。未送信の画像は、オンラインに復帰したら送信します。",
    ],
    ["送れていないなら", { failing: true }, "未送信の画像があります。自動で再送信しています。"],
  ])("%s、画像が残っていると伝える", async (_, state, message) => {
    Object.assign(fakeSyncStatus, { imagesPending: true, ...state });
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(message);
    expect(await isRed()).toBe("stale" in state);
  });

  it("メモも残っていれば、メモの件数で伝える", async () => {
    Object.assign(fakeSyncStatus, { pending: 2, imagesPending: true, failing: true });
    await render(SyncStatus);
    await expect
      .element(notice)
      .toHaveTextContent("未送信のメモが2件あります。自動で再送信しています。");
  });
});

describe("端末への保存の失敗", () => {
  const SAVE_FAILED = "この端末に保存できませんでした。端末の空き容量を確認してください。";

  it("保存できなかったら、空き容量を確かめるよう赤で伝える(送信待ちの知らせより先に)", async () => {
    Object.assign(fakeSyncStatus, { saveFailed: true, pending: 2, stale: true });
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(SAVE_FAILED);
    expect(await isRed()).toBe(true);
  });
});

describe("端末からの読み込みの失敗", () => {
  const LOAD_FAILED = "この端末に保存したメモを読み込めませんでした。";
  const UNSAVED = "新しく書いた内容も、この端末に保存できていません。";
  const reloadButton = page.getByRole("button", { name: "再読み込みする" });

  it("読み込めなかったら、再読み込みのボタンと一緒に赤ですぐ伝える(送信待ちの知らせより先に)", async () => {
    Object.assign(fakeSyncStatus, { loadFailed: true, pending: 2, stale: true });
    await render(SyncStatus);
    expect(await isRed()).toBe(true);
    // ボタンは文の終わりに続けて置く
    expect(urgent.element().textContent?.trim()).toBe(`${LOAD_FAILED}再読み込みする`);
    await expect.element(urgent.getByRole("button", { name: "再読み込みする" })).toBeVisible();
  });

  it("保存にも失敗したら、書いた内容が残らないことを、保存の失敗の知らせの代わりに足す", async () => {
    fakeSyncStatus.loadFailed = true;
    await render(SyncStatus);
    await expect.element(urgent).toHaveTextContent(`${LOAD_FAILED}再読み込みする`);
    Object.assign(fakeSyncStatus, { saveFailed: true, ownSaveFailed: true });
    await expect
      .poll(() => urgent.element().textContent?.trim())
      .toBe(`${LOAD_FAILED}${UNSAVED}再読み込みする`);
  });

  it("受け取った分だけを保存できなかったときは、書いた内容が残らないとは足さない", async () => {
    Object.assign(fakeSyncStatus, { loadFailed: true, saveFailed: true });
    await render(SyncStatus);
    await expect.element(urgent).toHaveTextContent(`${LOAD_FAILED}再読み込みする`);
  });

  it("画面が古いときは、そちらを先に出す(更新すれば、読み込み直すことにもなるため)", async () => {
    Object.assign(fakeSyncStatus, { loadFailed: true, outdated: true });
    await render(SyncStatus);
    await expect.element(page.getByRole("button", { name: "更新する" })).toBeVisible();
    await expect.element(urgent).not.toHaveTextContent(LOAD_FAILED);
    await expect.element(reloadButton).not.toBeInTheDocument();
  });

  it("読み込めていれば、出さない", async () => {
    await render(SyncStatus);
    await expectNoNotice();
    await expect.element(reloadButton).not.toBeInTheDocument();
  });

  it("再読み込みのボタンを押したら、画面を読み込み直す", async () => {
    fakeSyncStatus.loadFailed = true;
    await render(SyncStatus);
    await reloadButton.click();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it("サイドバーの裏に隠れている間は、Tab で選べなくする", async () => {
    fakeSyncStatus.loadFailed = true;
    await render(SyncStatus, { actionsCovered: true });
    await expect.element(reloadButton).toHaveAttribute("tabindex", "-1");
  });
});

describe.each(["light", "dark"])("%s のテーマ", (theme) => {
  it.each([
    ["ふだんの知らせ", { pending: 1, online: false }],
    ["赤の知らせ", { pending: 1, stale: true }],
  ])("%sの文字は、知らせの枠の背景に対して、色の比が4.5以上", async (_, state) => {
    document.documentElement.dataset.theme = theme;
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(notice).toBeVisible();
    expect(await contrastWithBackground(text())).toBeGreaterThanOrEqual(4.5);
  });
});

it("ふだんの知らせは、赤にしない(自動で送り直し、利用者がすることはないため)", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, online: false });
  await render(SyncStatus);
  expect(await isRed()).toBe(false);
});

describe("注意の印(色が見分けにくくても、急ぎの知らせと分かるように)", () => {
  const box = () => noticeBox(notice.element());

  it.each([
    ["1日以上残っている", { pending: 1, stale: true }],
    ["端末に保存できない", { saveFailed: true }],
    ["端末から読み込めない", { loadFailed: true }],
    ["画面が古い", { outdated: true }],
  ])("急ぎの知らせ(%s)は、文の前に印を付け", async (_, state) => {
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(urgent).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).not.toBeNull();
  });

  it.each([
    ["オフライン", { pending: 1, online: false }],
    ["送り直している", { pending: 1, failing: true }],
    ["同期しました", { result: "done" }],
    ["同期できませんでした", { result: "failed" }],
  ] as const)("ふだんの知らせ(%s)には、印を付けない", async (_, state) => {
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(calm).not.toBeEmptyDOMElement();
    expect(box().querySelector("svg")).toBeNull();
  });

  it("急ぎとふだんを行き来したら、印も付け外しする。文は変えない", async () => {
    const OFFLINE = "オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。";
    const STALE = "未送信のメモが1件、1日以上残っています。通信の状態を確認してください。";
    Object.assign(fakeSyncStatus, { pending: 1, online: false });
    await render(SyncStatus);
    await expect.element(calm).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).toBeNull();

    fakeSyncStatus.stale = true;
    await expect.element(urgent).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).not.toBeNull();
    expect(urgent.element().textContent?.trim()).toBe(STALE);

    fakeSyncStatus.stale = false;
    await expect.element(calm).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).toBeNull();
    expect(calm.element().textContent?.trim()).toBe(OFFLINE);
  });
});

const STOPPED = "新しいバージョンがあります。更新するまで、メモの追加や編集はできません。";

it.each([
  ["送信待ちがなくても", {}, STOPPED],
  [
    "送信待ちが1日より長く残っていても",
    { pending: 2, stale: true },
    `${STOPPED}未送信のメモは、更新した後に送信します。`,
  ],
  ["同期ボタンを押した結果があっても", { result: "done" }, STOPPED],
  // 端末に保存できないのは、新しい版に譲ったためのことがあり、更新すれば直るため
  ["端末に保存できなかったとしても", { saveFailed: true }, STOPPED],
  // 新しい版になったデータベースを開けなかったときは、読み込めなかったことにもなるが、更新すれば直るため
  ["端末から読み込めなかったとしても", { loadFailed: true }, STOPPED],
] as const)(
  "画面が古ければ、%s、更新するよう更新ボタンと一緒に赤で伝える(送ることも受け取ることもできないため)",
  async (_, state, text) => {
    Object.assign(fakeSyncStatus, { outdated: true, ...state });
    await render(SyncStatus);
    expect(await isRed()).toBe(true);
    // 文の全体を比べる(含むかでは、未送信の文が余計に付いていても通るため)。更新ボタンは文の終わりに続けて置く
    expect(notice.element().textContent?.trim()).toBe(`${text}更新する`);
    await expect.element(notice.getByRole("button", { name: "更新する" })).toBeVisible();
  },
);

it("画面が古くなければ、更新ボタンを出さない", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, stale: true });
  await render(SyncStatus);
  await expect.element(page.getByRole("button", { name: "更新する" })).not.toBeInTheDocument();
});

it("急ぎの知らせ(赤)は、すぐ読む囲み(alert)に、ふだんの知らせは控えめな囲み(status)に入れる。囲みは置いたまま、中身だけを移す", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, online: false });
  await render(SyncStatus);
  const [calmRegion, urgentRegion] = [calm.element(), urgent.element()];
  await expect
    .element(calm)
    .toHaveTextContent("オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。");
  await expect.element(urgent).toBeEmptyDOMElement();

  fakeSyncStatus.stale = true;
  await expect
    .element(urgent)
    .toHaveTextContent("未送信のメモが1件、1日以上残っています。通信の状態を確認してください。");
  await expect.element(calm).toBeEmptyDOMElement();
  expect([calm.element(), urgent.element()]).toEqual([calmRegion, urgentRegion]);
});

describe("画面が古くなったときに選んでいる所", () => {
  // 画面が古くなると、App.svelte が書く欄・カード等を止める(inert)。止める所の代わりの入力欄
  function focusedInput(): HTMLInputElement {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    return input;
  }

  it("止めた所(inert の中)を選んでいたら、更新ボタンを選ぶ(選択がページの頭に落ちないように)", async () => {
    const input = focusedInput();
    await render(SyncStatus);
    input.inert = true;
    fakeSyncStatus.outdated = true;
    await expect.element(page.getByRole("button", { name: "更新する" })).toHaveFocus();
    input.remove();
  });

  it("止めていない所(名前を変えている途中の入力欄等)を選んでいたら、そのままにする", async () => {
    const input = focusedInput();
    await render(SyncStatus);
    fakeSyncStatus.outdated = true;
    await expect.element(page.getByRole("button", { name: "更新する" })).toBeInTheDocument();
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("知らせごと消えたら(サインイン画面に替わった等)、選べる更新ボタンとして返さない", async () => {
    fakeSyncStatus.outdated = true;
    const { unmount } = await render(SyncStatus);
    const button = page.getByRole("button", { name: "更新する" });
    await expect.element(button).toBeInTheDocument();
    expect(focusableUpdateButton()).toBe(button.element());
    unmount();
    expect(focusableUpdateButton()).toBeUndefined();
  });
});

describe("同期ボタンを押した結果", () => {
  it.each([
    ["できたら", "done", "同期しました。"],
    ["できなかったら", "failed", "同期できませんでした。"],
  ] as const)("%s、送れていない知らせがなければ、控えめに伝える", async (_, result, text) => {
    fakeSyncStatus.result = result;
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(text);
    expect(await isRed()).toBe(false);
  });

  it("送れていない知らせがあれば、そちらを出す(そちらのほうが詳しいため)", async () => {
    Object.assign(fakeSyncStatus, { pending: 2, failing: true, result: "failed" });
    await render(SyncStatus);
    await expect
      .element(notice)
      .toHaveTextContent("未送信のメモが2件あります。自動で再送信しています。");
  });

  it("結果が消えたら、知らせも消す", async () => {
    fakeSyncStatus.result = "done";
    await render(SyncStatus);
    await expect.element(notice).toBeInTheDocument();
    fakeSyncStatus.result = null;
    await expectNoNotice();
  });
});
