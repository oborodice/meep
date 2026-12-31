// 端末に既に残っている名前と値、古い版と新しい版が互いに使う名前を、今の版も使うかを確かめる。
// 名前は、コードの定数を使わずに書き写す(定数と一緒に変わると、端末に残したものを見失うこと・ほかの版と通じなくなることに気付けないため)。
// ここが落ちたら、テストを合わせる前に、コードの名前を戻す。サインインの Cookie の名前は、worker/app/auth.integration.test.ts が見る
import { openDB } from "idb";
import { beforeEach, expect, it, vi } from "vitest";
import { stubBrowser } from "../../test/browser";

beforeEach(() => {
  // 端末に残したものを、読み込んだときに読むファイルがあるため、テストごとに読み込み直す
  vi.resetModules();
  stubBrowser({ signedIn: false });
});

// 名前を変えると、保存したメモ・送り終えていない変更・書きかけを見失う。版を上げると、どれも消える(shared/db/connection.ts の upgrade)。
// 今までの形を新しい形と並べて読めるなら、版は上げない
it("前の版と同じ名前と版で、データベースを開く", async () => {
  const { getAllMemos } = await import("#shared/db");
  await getAllMemos();
  expect(await indexedDB.databases()).toEqual([{ name: "meep", version: 9 }]);
});

// 変えると、更新する前の書きかけを見失う。画像の中身は、メモの画像と同じ形で残っている
it("前の版が残した書きかけを、画像と一緒に引き取る", async () => {
  await (await import("#shared/db")).getAllMemos();
  const db = await openDB("meep");
  const image = { id: "i", width: 10, height: 20, type: "image/webp" };
  await db.put(
    "meta",
    { id: "d", owner: "t", categoryId: "c", body: "書きかけ", images: [image], updatedAt: 1 },
    "draft:d",
  );
  for (const kind of ["large", "thumb"])
    await db.put("images", {
      id: "i",
      kind,
      bytes: new Uint8Array([1]).buffer,
      type: "image/webp",
    });
  db.close();
  const { drafts } = await import("../memos/drafts.svelte");
  const draft = await drafts.claim("c");
  expect([draft?.id, draft?.body]).toEqual(["d", "書きかけ"]);
  expect(draft?.attachments.images).toMatchObject([{ width: 10, height: 20, type: "image/webp" }]);
});

// 変えると、更新するための読み込み直しで、直前に打った文字を失う
it("前の版が、保存し終えずに残した文字を重ねる", async () => {
  const { getAllMemos, takeUpUnsaved } = await import("#shared/db");
  const { memo, saveMemoSent } = await import("#shared/test/memos");
  await saveMemoSent(memo("a"));
  const db = await openDB("meep");
  const unsaved = { store: "memos", id: "a", text: "打った文字", updatedAt: 9 };
  await db.put("meta", unsaved, "unsaved:a");
  db.close();
  await takeUpUnsaved("memos");
  expect(await getAllMemos()).toEqual([memo("a", "打った文字", { updatedAt: 9 })]);
});

// 変えると、更新の間に、開いている前の版のタブの書きかけを、閉じたタブのものとして引き取ってしまう
it("タブを開いている間、前の版と同じ頭の名前のロックを持つ", async () => {
  await import("../memos/drafts.svelte");
  await vi.waitFor(async () =>
    expect(await heldLocks()).toEqual([expect.stringMatching(/^meep-tab:/)]),
  );
});

// 変えると、更新した端末が、どれもサインインの画面になる
it("前の版が付けた、サインインの印を読む", async () => {
  localStorage.setItem("meep:signed-in", "1");
  const { session } = await import("../auth/session.svelte");
  expect(session.signInRequired).toBe(false);
});

// 変えると、更新する前に終えていなかったサインアウトの続きをせず、メモが端末に残る
it("前の版が付けた、終えていないサインアウトの印を読む", async () => {
  localStorage.setItem("meep:signing-out", "1767000000000");
  const { unfinishedSignOut, ARRIVED_AFTER_MS } = await import("../auth/unfinished-sign-out");
  expect(unfinishedSignOut.exists).toBe(true);
  // 時刻も読めて、済んでいなかったと分かれば消す
  unfinishedSignOut.stillSignedIn(1767000000000 + ARRIVED_AFTER_MS - 1);
  expect(unfinishedSignOut.exists).toBe(true);
  unfinishedSignOut.stillSignedIn(1767000000000 + ARRIVED_AFTER_MS);
  expect(unfinishedSignOut.exists).toBe(false);
});

// 変えると、選んだ色が「自動」に戻る
it.each(["light", "dark"])("前の版が覚えた色(%s)を読む", async (choice) => {
  localStorage.setItem("meep:theme", choice);
  const { readTheme } = await import("../theme/theme");
  expect(readTheme()).toBe(choice);
});

// 変えると、閉じておいたサイドバーが開く
it("前の版が覚えた、サイドバーを閉じたことを読む", async () => {
  localStorage.setItem("meep:sidebar-closed", "1");
  const { readSidebarOpen } = await import("../nav/shell/sidebar-open");
  expect(readSidebarOpen()).toBe(false);
});

// 今、どこかのタブが持っているロックの名前。一覧は取った順とは限らないため、並べ替える
async function heldLocks(): Promise<(string | undefined)[]> {
  const { held = [] } = await navigator.locks.query();
  return held.map(({ name }) => name).toSorted();
}

// 更新の間は、古い版のタブと新しい版のタブが並んで動く。変えると、2つの版が同時に送り、古い内容で上書きすることがある
it("送るときに、前の版と同じロックを取る", async () => {
  const { withSendLock } = await import("#shared/send");
  expect(await withSendLock(heldLocks)).toEqual(["meep-send"]);
});

// 変えると、古い版のタブのサインアウトが、新しい版のタブの書きかけの編集を待たずに消す
it("書きかけの編集と書けなかった編集があるときに、前の版と同じロックを取る", async () => {
  const { setEditing, setWriteFailed } = await import("./edit-locks");
  setEditing(true);
  setWriteFailed("memo", true);
  await vi.waitFor(async () =>
    expect(await heldLocks()).toEqual(["meep-failed-write:memo", "meep-pending-edits"]),
  );
  setEditing(false);
  setWriteFailed("memo", false);
});

// 変えると、更新の間、古い版のタブが使っているカードの、打っている途中の本文を、その度に重ねて送る
it("使っているカードに、前の版と同じロックを取る", async () => {
  const { holdCard } = await import("./card-locks");
  const release = holdCard("a");
  await vi.waitFor(async () => expect(await heldLocks()).toEqual(["meep-card:a"]));
  release();
});

// 変えると、更新の間、新しい版のタブが受け持っていても、古い版のタブが受け取りに行く
// (1回で、画面が古いと分かって止まるため、増えるリクエストは1つ)
it("一定間隔の受け取りを1つのタブに絞るロックは、前の版と同じ名前", async () => {
  const { POLL_LOCK } = await import("../sync/sync");
  expect(POLL_LOCK).toBe("meep-poll");
});

// 更新ボタンを押すと、古い版の画面が、新しい版の Service Worker にこれを送る。変えると、新しい Service Worker が交代せず、
// ボタンが待ったままになり、アプリの画面を全て閉じて開き直すまで更新できない
it("前の版の画面と同じ知らせで、Service Worker に交代を頼む", async () => {
  const { SKIP_WAITING } = await import("#shared/build");
  expect(SKIP_WAITING).toBe("skip-waiting");
});

// 更新ボタンを押したタブのほかにも、古い版の画面が残っていて、閉じるときに、新しい版の Service Worker にこれを送る。
// 変えると、そのときに残した文字が、次にアプリを開くまで送られない
it("前の版の画面と同じ知らせで、Service Worker に残したものを送るよう頼む", async () => {
  const { SEND_LEFT } = await import("#shared/send");
  expect(SEND_LEFT).toBe("send-left");
});

// 古い版の画面が頼んだものは、更新の後、新しい版の Service Worker に届く。変えると、頼まれた送信をせず、
// オフラインで書いたメモが、次にアプリを開くまで送られない
it("前の版と同じ名前で、つながったときの送信を頼む", async () => {
  const { SYNC_TAG } = await import("#shared/send");
  expect(SYNC_TAG).toBe("outbox");
});
