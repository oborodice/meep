import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeSession, resetSession } from "../../test/fake-session.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { contrastWithBackground, isErrorColor } from "../../test/color";
import { noticeBox } from "../../test/notice";
import { setBrowserTextSize } from "../../test/text-size";
import { leadingWarning } from "../../test/warning";
import { openDialog } from "../../test/open-dialog";
import { quietPeriod } from "../../test/wait";
import { imageFile, resized } from "../../test/images";
import { Attachments } from "../images/attach/attachments.svelte";
import { resizeImage, type ResizedImage } from "../images/resize";
import { reloadPage } from "../reload";
import { updateApp } from "./update";
import { RECEIVING_DELAY_MS } from "./first-receipt.svelte";
import { STALE_AFTER_DAYS } from "./stale";
import SyncStatus, { focusableOutdatedNotice } from "./SyncStatus.svelte";

// 同期の状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeSyncStatus はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../auth/session.svelte", async () => ({
  session: (await import("../../test/fake-session.svelte")).fakeSession,
}));
// 縮め終えるときを、テストが決めるため
vi.mock("../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../images/resize")>()),
  resizeImage: vi.fn(),
}));
// 本当に読み込み直すと、テストの画面ごと読み込み直すため
vi.mock("../reload", () => ({ reloadPage: vi.fn() }));
vi.mock("./update", () => ({ updateApp: vi.fn() }));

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
  resetMemos();
  // 前のテストの受け取りの様子(first-receipt.svelte.ts)を、次に残さない
  flushSync();
});

it.each([
  ["長く残っていても", "stale"],
  ["オフラインでも", "offline"],
  ["送れていなくても", "failing"],
] as const)("送信待ちがなければ、%s出さない", async (_, heldBy) => {
  fakeSyncStatus.heldBy = heldBy;
  await render(SyncStatus);
  await expectNoNotice();
});

it("オフラインなら、つながったら送ると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, heldBy: "offline" });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ2件は、オンラインに復帰したら送信します。");
});

it("つながっていて送れていないなら、送り直していると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, heldBy: "failing" });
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
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。");
  fakeSyncStatus.pending = 3;
  await expect
    .element(notice)
    .toHaveTextContent("オフラインです。未送信のメモ3件は、オンラインに復帰したら送信します。");
  Object.assign(fakeSyncStatus, { heldBy: "failing" });
  await expect
    .element(notice)
    .toHaveTextContent("未送信のメモが3件あります。自動で再送信しています。");
});

it("送信待ちが長く残っていたら、件数とは別に(どれもが長いとは限らないため)、決めた日数と一緒に、通信とサーバを確かめるよう赤で伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, heldBy: "stale" });
  await render(SyncStatus);
  await expect
    .element(notice)
    .toHaveTextContent(
      `未送信のメモが2件あります。${STALE_AFTER_DAYS}日以上残っているものがあるため、通信の状態とサーバを確認してください。`,
    );
  expect(await isRed()).toBe(true);
});

it.each([
  ["送信待ちがなくても控えめに", {}, false],
  ["送れていない知らせより先に、控えめに", { pending: 2, heldBy: "failing" }, false],
  ["オフラインの知らせより先に、控えめに", { pending: 2, heldBy: "offline" }, false],
  ["同期できなかった結果より先に、控えめに", { result: "failed" }, false],
  ["送信待ちが長く残っていたら赤で", { pending: 2, heldBy: "stale" }, true],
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
    .toHaveTextContent(
      "この端末に保存できませんでした。端末の空き容量を確認してください。空きがあるときは、書いた内容をコピーしてから、アプリを開き直してください。",
    );
});

describe("送信待ちが画像だけのとき(メモを送った後に、画像を積み直したとき)", () => {
  it.each([
    [
      "長く残っていたら、赤で",
      "stale",
      `未送信の画像が、${STALE_AFTER_DAYS}日以上残っています。通信の状態とサーバを確認してください。`,
    ],
    [
      "オフラインなら",
      "offline",
      "オフラインです。未送信の画像は、オンラインに復帰したら送信します。",
    ],
    ["送れていないなら", "failing", "未送信の画像があります。自動で再送信しています。"],
  ] as const)("%s、画像が残っていると伝える", async (_, heldBy, message) => {
    Object.assign(fakeSyncStatus, { imagesPending: true, heldBy });
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(message);
    expect(await isRed()).toBe(heldBy === "stale");
  });

  it.each([
    ["長く残っていたら", "stale", /^未送信のメモが2件あります。.*日以上/],
    ["オフラインなら", "offline", /^オフラインです。未送信のメモ2件は/],
    ["送れていないなら", "failing", /^未送信のメモが2件あります。自動で/],
  ] as const)("%s、メモも残っていれば、メモの件数で伝える", async (_, heldBy, message) => {
    Object.assign(fakeSyncStatus, { pending: 2, imagesPending: true, heldBy });
    await render(SyncStatus);
    await expect.element(notice).toMatchTextContent(message);
  });
});

describe("端末への保存の失敗", () => {
  const SAVE_FAILED =
    "この端末に保存できませんでした。端末の空き容量を確認してください。空きがあるときは、書いた内容をコピーしてから、アプリを開き直してください。";

  it("保存できなかったら、空き容量を確かめ、空きがあれば書いた内容をコピーして開き直すよう、赤で伝える(送信待ちの知らせより先に)", async () => {
    Object.assign(fakeSyncStatus, { saveFailed: true, pending: 2, heldBy: "stale" });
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
    Object.assign(fakeSyncStatus, { loadFailure: "other", pending: 2, heldBy: "stale" });
    await render(SyncStatus);
    expect(await isRed()).toBe(true);
    // ボタンは文の終わりに続けて置く
    expect(urgent.element().textContent?.trim()).toBe(`${LOAD_FAILED}再読み込みする`);
    await expect.element(urgent.getByRole("button", { name: "再読み込みする" })).toBeVisible();
  });

  it("保存にも失敗したら、書いた内容が残らないことを、保存の失敗の知らせの代わりに足す", async () => {
    fakeSyncStatus.loadFailure = "other";
    await render(SyncStatus);
    await expect.element(urgent).toHaveTextContent(`${LOAD_FAILED}再読み込みする`);
    Object.assign(fakeSyncStatus, { saveFailed: true, ownSaveFailed: true });
    await expect
      .poll(() => urgent.element().textContent?.trim())
      .toBe(`${LOAD_FAILED}${UNSAVED}再読み込みする`);
  });

  it("データベースを開くのを待ちきれなかったら、ほかのタブを表示するか閉じるよう、書いた内容が残らないことより先に足す", async () => {
    const OTHER_TABS = "ほかのタブでも開いているときは、そのタブを表示するか閉じてください。";
    fakeSyncStatus.loadFailure = "timedOut";
    await render(SyncStatus);
    await expect.element(urgent).toHaveTextContent(`${LOAD_FAILED}${OTHER_TABS}再読み込みする`);
    Object.assign(fakeSyncStatus, { saveFailed: true, ownSaveFailed: true });
    await expect
      .element(urgent)
      .toHaveTextContent(`${LOAD_FAILED}${OTHER_TABS}${UNSAVED}再読み込みする`);
  });

  it("受け取った分だけを保存できなかったときは、書いた内容が残らないとは足さない", async () => {
    Object.assign(fakeSyncStatus, { loadFailure: "other", saveFailed: true });
    await render(SyncStatus);
    await expect.element(urgent).toHaveTextContent(`${LOAD_FAILED}再読み込みする`);
  });

  it("画面が古いときは、そちらを先に出す(更新すれば、読み込み直すことにもなるため)", async () => {
    Object.assign(fakeSyncStatus, { loadFailure: "other", outdated: true });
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
    fakeSyncStatus.loadFailure = "other";
    await render(SyncStatus);
    await reloadButton.click();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  // 幅は、画面の幅 320px のスマホでの、知らせの最も広い幅
  it("文字を大きくして、ボタンの名前だけでも1行に収まらなければ、名前を折り返して文の左の端にそろえ、知らせからはみ出さない", async () => {
    await setBrowserTextSize(32);
    fakeSyncStatus.loadFailure = "other";
    const { container } = await render(SyncStatus);
    container.style.width = "224px";
    await expect.element(reloadButton).toBeVisible();
    const box = noticeBox(reloadButton.element());
    expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    const name = document.createRange();
    name.selectNodeContents(reloadButton.element());
    const lefts = [...name.getClientRects()].map((line) => line.left);
    expect(lefts.length).toBeGreaterThan(1);
    expect(new Set(lefts).size).toBe(1);
    const sentence = document.createRange();
    sentence.selectNodeContents(text().firstChild!);
    expect(lefts[0]).toBeCloseTo(sentence.getClientRects()[0].left, 0);
  });

  it("サイドバーの裏に隠れている間は、Tab で選べなくする", async () => {
    fakeSyncStatus.loadFailure = "other";
    await render(SyncStatus, { actionsCovered: true });
    await expect.element(reloadButton).toHaveAttribute("tabindex", "-1");
  });
});

describe.each(["light", "dark"])("%s のテーマ", (theme) => {
  it.each([
    ["ふだんの知らせ", { pending: 1, heldBy: "offline" }],
    ["赤の知らせ", { pending: 1, heldBy: "stale" }],
  ])("%sの文字は、知らせの枠の背景に対して、色の比が4.5以上", async (_, state) => {
    document.documentElement.dataset.theme = theme;
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(notice).toBeVisible();
    expect(await contrastWithBackground(text())).toBeGreaterThanOrEqual(4.5);
  });
});

it("ふだんの知らせは、赤にしない(自動で送り直し、利用者がすることはないため)", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  await render(SyncStatus);
  expect(await isRed()).toBe(false);
});

describe("注意の印(色が見分けにくくても、急ぎの知らせと分かるように)", () => {
  const box = () => noticeBox(notice.element());

  it.each([
    ["長く残っている", { pending: 1, heldBy: "stale" }],
    ["端末に保存できない", { saveFailed: true }],
    ["端末から読み込めない", { loadFailure: "other" }],
    ["画面が古い", { outdated: true }],
  ])("急ぎの知らせ(%s)は、文の前に印を付け", async (_, state) => {
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(urgent).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).not.toBeNull();
  });

  it.each([
    ["オフライン", { pending: 1, heldBy: "offline" }],
    ["送り直している", { pending: 1, heldBy: "failing" }],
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
    const STALE = `未送信のメモが1件あります。${STALE_AFTER_DAYS}日以上残っているものがあるため、通信の状態とサーバを確認してください。`;
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await render(SyncStatus);
    await expect.element(calm).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).toBeNull();

    fakeSyncStatus.heldBy = "stale";
    await expect.element(urgent).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).not.toBeNull();
    expect(urgent.element().textContent?.trim()).toBe(STALE);

    fakeSyncStatus.heldBy = "offline";
    await expect.element(calm).not.toBeEmptyDOMElement();
    expect(leadingWarning(box())).toBeNull();
    expect(calm.element().textContent?.trim()).toBe(OFFLINE);
  });
});

const STOPPED = "新しいバージョンがあります。更新するまで、メモの追加や編集はできません。";

it.each([
  ["送信待ちがなくても", {}, STOPPED],
  [
    "送信待ちが長く残っていても",
    { pending: 2, heldBy: "stale" },
    `${STOPPED}未送信のメモは、更新した後に送信します。`,
  ],
  ["同期ボタンを押した結果があっても", { result: "done" }, STOPPED],
  // 端末に保存できないのは、新しい版に譲ったためのことがあり、更新すれば直るため
  ["受け取った分を端末に保存できなかったとしても", { saveFailed: true }, STOPPED],
  // 書けなかった画像は、外したときに伝え終えていて、更新して消えるものはないため
  ["画像を端末に保存できなかったとしても", { saveFailed: true, ownSaveFailed: true }, STOPPED],
  [
    "このタブで書いたものが、端末に保存できないまま書き直しを待っていれば、消えることも合わせて",
    { saveFailed: true, ownSaveFailed: true, writesFailing: true },
    `${STOPPED}この端末に保存できていない内容は、更新すると消えます。`,
  ],
  // 新しい版になったデータベースを開けなかったときは、読み込めなかったことにもなるが、更新すれば直るため
  ["端末から読み込めなかったとしても", { loadFailure: "other" }, STOPPED],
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

it("画面が古くなったときに画像を縮めている途中なら、縮め終えるまで、更新すると消えることも伝える(端末に残すのは、縮め終えてからのため)", async () => {
  const resizing = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValueOnce(resizing.promise);
  const added = new Attachments().add([imageFile("a")]);
  fakeSyncStatus.outdated = true;
  await render(SyncStatus);
  const button = "更新する";
  await expect.element(notice.getByRole("button", { name: button })).toBeVisible();
  expect(notice.element().textContent?.trim()).toBe(
    `${STOPPED}添付が終わっていない画像は、更新すると消えます。${button}`,
  );
  resizing.resolve(resized("a"));
  await added;
  await expect.poll(() => notice.element().textContent?.trim()).toBe(`${STOPPED}${button}`);
});

it("画面が古くなければ、更新ボタンを出さない", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, heldBy: "stale" });
  await render(SyncStatus);
  await expect.element(page.getByRole("button", { name: "更新する" })).not.toBeInTheDocument();
});

it("急ぎの知らせ(赤)は、すぐ読む囲み(alert)に、ふだんの知らせは控えめな囲み(status)に入れる。囲みは置いたまま、中身だけを移す", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  await render(SyncStatus);
  const [calmRegion, urgentRegion] = [calm.element(), urgent.element()];
  await expect
    .element(calm)
    .toHaveTextContent("オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。");
  await expect.element(urgent).toBeEmptyDOMElement();

  fakeSyncStatus.heldBy = "stale";
  await expect
    .element(urgent)
    .toHaveTextContent(
      `未送信のメモが1件あります。${STALE_AFTER_DAYS}日以上残っているものがあるため、通信の状態とサーバを確認してください。`,
    );
  await expect.element(calm).toBeEmptyDOMElement();
  expect([calm.element(), urgent.element()]).toEqual([calmRegion, urgentRegion]);
});

it("囲みごと止まっている間(サインイン画面に切り替わった)に変わった知らせは、また使えるようになったときに文を入れ直して読ませる", async () => {
  const { container } = await render(SyncStatus);
  container.inert = true;
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  const shownText = () => container.querySelector("[data-notice-text]");
  await expect.poll(shownText).not.toBeNull();
  const before = shownText();
  container.inert = false;
  await expect.poll(shownText).not.toBe(before);
});

describe("モーダルの dialog が開いている間(後ろの知らせは、読み上げに出ない)", () => {
  // 閉じる前後で、知らせの文と枠の要素が入れ替わったか
  async function replacedByClosing(dialog: HTMLDialogElement) {
    const [before, box] = [text(), noticeBox(text())];
    dialog.close();
    await quietPeriod();
    return { text: text() !== before, box: noticeBox(text()) !== box };
  }

  it("変わった知らせは、閉じたときに文を入れ直して読ませる(枠は替えず、出るときの動きは繰り返さない)", async () => {
    await render(SyncStatus);
    const dialog = openDialog();
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await expect.element(notice).toBeInTheDocument();
    expect(await replacedByClosing(dialog)).toEqual({ text: true, box: false });
  });

  it("画面が古い知らせは、入れ直さない(dialog も同時に閉じ、文を選んでいることもあるため)", async () => {
    await render(SyncStatus);
    const dialog = openDialog();
    fakeSyncStatus.outdated = true;
    await expect.element(notice).toBeInTheDocument();
    expect((await replacedByClosing(dialog)).text).toBe(false);
  });

  it("サインアウトの最中に画面が古くなったら、終わったときに入れ直す(その間の画面は、古くなっても閉じず、読まれないため)", async () => {
    await render(SyncStatus);
    fakeSession.signingOut = true;
    onTestFinished(resetSession);
    const dialog = openDialog();
    fakeSyncStatus.outdated = true;
    await expect.element(notice).toBeInTheDocument();
    // 終わると、印を下ろしてから、画面が消える
    fakeSession.signingOut = false;
    flushSync();
    expect((await replacedByClosing(dialog)).text).toBe(true);
  });
});

describe("画面が古くなったときに選んでいる所", () => {
  // 画面が古くなると、App.svelte が書く欄・カード等を止める(inert)。止める所の代わりの入力欄
  function focusedInput(): HTMLInputElement {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    return input;
  }

  it("止めた所(inert の中)を選んでいたら、知らせの文を選ぶ(選択がページの頭に落ちないように)。次の Tab で、更新ボタンを選べる", async () => {
    const input = focusedInput();
    await render(SyncStatus);
    input.inert = true;
    fakeSyncStatus.outdated = true;
    await expect.element(page.getByText(/^新しいバージョン/)).toHaveFocus();
    await userEvent.tab();
    await expect.element(page.getByRole("button", { name: "更新する" })).toHaveFocus();
    input.remove();
  });

  it.each(["{ }", "{Enter}"])(
    "気付かずに打ち続けても(%s)、更新しない(書いている途中で、画面が読み込み直されないように)",
    async (key) => {
      const input = focusedInput();
      await render(SyncStatus);
      input.inert = true;
      fakeSyncStatus.outdated = true;
      await expect.element(page.getByRole("button", { name: "更新する" })).toBeInTheDocument();
      await userEvent.keyboard(key);
      expect(updateApp).not.toHaveBeenCalled();
      input.remove();
    },
  );

  it("止めていない所(名前を変えている途中の入力欄等)を選んでいたら、そのままにする", async () => {
    const input = focusedInput();
    await render(SyncStatus);
    fakeSyncStatus.outdated = true;
    await expect.element(page.getByRole("button", { name: "更新する" })).toBeInTheDocument();
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("知らせごと消えたら(サインイン画面に替わった等)、選べる知らせとして返さない", async () => {
    fakeSyncStatus.outdated = true;
    const { unmount } = await render(SyncStatus);
    const button = page.getByRole("button", { name: "更新する" });
    await expect.element(button).toBeInTheDocument();
    expect(focusableOutdatedNotice()).toBe(page.getByText(/^新しいバージョン/).element());
    unmount();
    expect(focusableOutdatedNotice()).toBeUndefined();
  });
});

describe("同期ボタンを押した結果", () => {
  it.each([
    ["できたら", "done", "同期しました。"],
    ["できなかったら", "failed", "同期できませんでした。自動で再度同期します。"],
    [
      "オフラインでできなかったら",
      "offline",
      "オフラインのため、同期できませんでした。自動で再度同期します。",
    ],
  ] as const)("%s、送れていない知らせがなければ、控えめに伝える", async (_, result, text) => {
    fakeSyncStatus.result = result;
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(text);
    expect(await isRed()).toBe(false);
  });

  it("送れていない知らせがあれば、そちらを出す(そちらのほうが詳しいため)", async () => {
    Object.assign(fakeSyncStatus, { pending: 2, heldBy: "failing", result: "failed" });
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

describe("サーバのメモを一度も受け取り終えていない間", () => {
  const FAILING = "メモをまだ受け取れていません。自動で再度受け取ります。";
  const OFFLINE = "オフラインです。オンラインに復帰したらメモを受け取ります。";

  beforeEach(() => {
    fakeMemos.received = false;
  });

  it("しばらくかかったら、受け取っていると控えめに伝え、受け取り終えたら消す", async () => {
    useFakeTimeouts();
    fakeSyncStatus.receiving = true;
    await render(SyncStatus);
    flushSync();
    expect(calm.element()).toBeEmptyDOMElement();
    vi.advanceTimersByTime(RECEIVING_DELAY_MS);
    flushSync();
    expect(calm.element()).toHaveTextContent("メモを受け取っています。");
    fakeMemos.received = true;
    flushSync();
    expect(calm.element()).toBeEmptyDOMElement();
  });

  it.each([
    ["失敗したら、受け取れていない", { receiveFailing: true }, FAILING],
    ["オフラインなら、失敗した後でも、そのこと", { online: false, receiveFailing: true }, OFFLINE],
    [
      "同期ボタンでできなかったときも、結果の代わりに、受け取れていない",
      { receiveFailing: true, result: "failed" },
      FAILING,
    ],
  ] as const)("%sと、控えめに伝える", async (_, state, text) => {
    Object.assign(fakeSyncStatus, state);
    await render(SyncStatus);
    await expect.element(calm).toHaveTextContent(text);
    await expect.element(urgent).toBeEmptyDOMElement();
  });

  it("送れていないメモもあれば、送れていない知らせに、受け取り終えていないことを足す", async () => {
    Object.assign(fakeSyncStatus, { pending: 1, online: false, heldBy: "offline" });
    await render(SyncStatus);
    const unsent = "オフラインです。未送信のメモ1件は、オンラインに復帰したら送信します。";
    await expect
      .element(calm)
      .toHaveTextContent(`${unsent}メモの受け取りも、まだ終わっていません。`);
    fakeMemos.received = true;
    await expect.element(calm).toHaveTextContent(unsent);
  });

  it("送れていないメモが長く残っていれば、受け取り終えていないことを足しても、赤のまま伝える", async () => {
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "stale", receiveFailing: true });
    await render(SyncStatus);
    await expect
      .element(urgent)
      .toMatchTextContent(/^未送信のメモが1件あります。.*残っているものがあるため、.*受け取りも/);
    await expect.element(calm).toBeEmptyDOMElement();
  });

  it.each([
    ["画面が古い", { outdated: true }, /^新しいバージョン/],
    ["端末に保存できていない", { saveFailed: true }, /^この端末に保存できませんでした。/],
    ["ほかのタブを長く待っている", { waitingLong: true }, /^同期に時間がかかっています。/],
  ])("%sなら、そちらを先に出す", async (_, state, text) => {
    Object.assign(fakeSyncStatus, { receiveFailing: true, ...state });
    await render(SyncStatus);
    await expect.element(notice).toMatchTextContent(text);
  });
});

describe("サーバのメモを受け取り終えた後", () => {
  it("受け取りに失敗しても、長く続くまでは、何も出さない", async () => {
    fakeSyncStatus.receiveFailing = true;
    await render(SyncStatus);
    await expectNoNotice();
  });

  it("長く受け取れていなければ、同期ボタンの結果より先に、控えめに伝え、受け取れたら消す", async () => {
    Object.assign(fakeSyncStatus, { receiveFailingLong: true, result: "failed" });
    await render(SyncStatus);
    await expect
      .element(calm)
      .toHaveTextContent("メモを受け取れていません。自動で再度受け取ります。");
    await expect.element(urgent).toBeEmptyDOMElement();
    Object.assign(fakeSyncStatus, { receiveFailingLong: false, result: null });
    await expectNoNotice();
  });

  it("送れていないメモもあれば、送れていない知らせに、受け取り終えていないことを足す", async () => {
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "failing", receiveFailingLong: true });
    await render(SyncStatus);
    await expect
      .element(calm)
      .toHaveTextContent(
        "未送信のメモが1件あります。自動で再送信しています。メモの受け取りも、まだ終わっていません。",
      );
  });
});
