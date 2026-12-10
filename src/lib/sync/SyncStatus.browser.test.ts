import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import SyncStatus from "./SyncStatus.svelte";

// 同期の状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeSyncStatus はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

const notice = page.getByRole("status");

beforeEach(() => {
  resetSyncStatus();
});

it.each([
  ["オフラインでも", { online: false }],
  ["送れていなくても", { failing: true }],
])("送信待ちがなければ、%s出さない", async (_, state) => {
  Object.assign(fakeSyncStatus, state);
  await render(SyncStatus);
  await expect.element(notice).not.toBeInTheDocument();
});

it("オフラインなら、送れていなくても、つながったら送ると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, online: false, failing: true });
  await render(SyncStatus);
  await expect.element(notice).toHaveTextContent("オフラインです。2件は、つながったら送ります");
});

it("つながっていて送れていないなら、送り直していると伝える", async () => {
  Object.assign(fakeSyncStatus, { pending: 2, failing: true });
  await render(SyncStatus);
  await expect.element(notice).toHaveTextContent("2件をまだ送れていません。自動で送り直しています");
});

it("つながっていて送れているなら、送信待ちがあっても出さない(送っている途中で、すぐ終わるため)", async () => {
  fakeSyncStatus.pending = 2;
  await render(SyncStatus);
  await expect.element(notice).not.toBeInTheDocument();
});

it("状態が変わったら、文言も変える", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, online: false });
  await render(SyncStatus);
  await expect.element(notice).toHaveTextContent("オフラインです。1件は、つながったら送ります");
  fakeSyncStatus.pending = 3;
  await expect.element(notice).toHaveTextContent("オフラインです。3件は、つながったら送ります");
  Object.assign(fakeSyncStatus, { online: true, failing: true });
  await expect.element(notice).toHaveTextContent("3件をまだ送れていません。自動で送り直しています");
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
    .toHaveTextContent("2件を1日以上送れていません。通信の状態を確かめてください");
  await expect.element(notice).toHaveClass("text-error");
});

it("ふだんの知らせは、赤にしない(自動で送り直し、利用者がすることはないため)", async () => {
  Object.assign(fakeSyncStatus, { pending: 1, online: false });
  await render(SyncStatus);
  await expect.element(notice).not.toHaveClass("text-error");
});

it.each([
  ["送信待ちがなくても", {}],
  ["送信待ちが1日より長く残っていても", { pending: 2, stale: true }],
  ["同期ボタンを押した結果があっても", { result: "done" }],
] as const)(
  "画面が古ければ、%s、開き直すよう赤で伝える(送ることも受け取ることもできないため)",
  async (_, state) => {
    Object.assign(fakeSyncStatus, { outdated: true, ...state });
    await render(SyncStatus);
    await expect
      .element(notice)
      .toHaveTextContent(
        "新しい版があります。Test App を全部閉じて、開き直してください(送れていないメモは、開き直した後に送ります)",
      );
    await expect.element(notice).toHaveClass("text-error");
  },
);

describe("同期ボタンを押した結果", () => {
  it.each([
    ["できたら", "done", "最新です"],
    ["できなかったら", "failed", "最新にできませんでした"],
  ] as const)("%s、送れていない知らせがなければ、控えめに伝える", async (_, result, text) => {
    fakeSyncStatus.result = result;
    await render(SyncStatus);
    await expect.element(notice).toHaveTextContent(text);
    await expect.element(notice).not.toHaveClass("text-error");
  });

  it("送れていない知らせがあれば、そちらを出す(そちらのほうが詳しいため)", async () => {
    Object.assign(fakeSyncStatus, { pending: 2, failing: true, result: "failed" });
    await render(SyncStatus);
    await expect
      .element(notice)
      .toHaveTextContent("2件をまだ送れていません。自動で送り直しています");
  });

  it("結果が消えたら、知らせも消す", async () => {
    fakeSyncStatus.result = "done";
    await render(SyncStatus);
    await expect.element(notice).toBeInTheDocument();
    fakeSyncStatus.result = null;
    await expect.element(notice).not.toBeInTheDocument();
  });
});
