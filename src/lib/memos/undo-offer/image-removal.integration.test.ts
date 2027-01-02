import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BODY_LENGTH, type Memo } from "#shared/memo";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { silenceErrors } from "#shared/test/console";
import { memoImage } from "#shared/test/memo";
import { stubBrowser, type Browser } from "../../../test/browser";
import { attached } from "../../../test/images";
import { idle, useFakeClock, advanceClock } from "../../../test/clock";
import { writtenAt } from "../../../test/written-at";
import { findById } from "../../by-id";

// 今の時刻(Date.now)。偽の時計で、この時刻から始める
const NOW = 1_000_000;

type Memos = (typeof import("../memos.svelte"))["memos"];

// ブラウザの代わり。テストごとに load で置き直す
let browser: Browser;

beforeEach(() => {
  // 取り消しを出す間を待たずに進め、時刻も決めるため、偽の時計を使う
  useFakeClock(NOW);
  // メモの一覧と、外した画像は、読み込んだファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

// ブラウザの仕組みを置いてから、画面のメモの状態と、それが使う補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load() {
  browser = stubBrowser();
  const helpers = await import("#shared/test/memos");
  return {
    ...(await import("../memos.svelte")),
    ...(await import("./undo-offer.svelte")),
    ...(await import("#shared/db")),
    ...(await import("../../../test/watch.svelte")),
    getMemo: helpers.getMemo,
    helpers,
  };
}

const inList = (memos: Memos, id: string) => findById(memos.list, id);
const ids = (list: readonly Memo[]) => list.map((memo) => memo.id);

describe("外した画像を元に戻す", () => {
  const [I1, I2, I3] = ["i1", "i2", "i3"].map(memoImage);

  // 本文 body と画像 images のメモ b を、端末に送り終えた状態で置いて読み込む(a は画像1枚)
  async function loadWith(images = [I1, I2, I3], body = "本文") {
    const loaded = await load();
    await loaded.helpers.saveMemoSent({ ...writtenAt("a", 1), images: [memoImage("a1")] });
    await loaded.helpers.saveMemoSent({ ...writtenAt("b", 2, body), images });
    await loaded.memos.load();
    return loaded;
  }
  const imageIds = (memos: Memos, id = "b") => inList(memos, id)!.images.map((image) => image.id);

  it("続けて外した画像を、まとめて元の並びに戻す。端末にも書かず、送らず、ほかのタブにも知らせない", async () => {
    const { memos, getMemo, getOutbox, UNDO_OFFER_MS } = await loadWith();
    memos.removeImage("b", "i2");
    memos.removeImage("b", "i1");
    expect(imageIds(memos)).toEqual(["i3"]);
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i2", "i1"] });
    memos.undoRemoveImages();
    expect(memos.removedImages).toBeNull();
    const before = { ...writtenAt("b", 2, "本文"), images: [I1, I2, I3] };
    expect(inList(memos, "b")).toEqual(before);
    await advanceClock(UNDO_OFFER_MS);
    expect(await getMemo("b")).toEqual(before);
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("付いていない画像・もう外した画像を外そうとしても、何もしない", async () => {
    const { memos, getOutbox } = await loadWith([I1, I2]);
    memos.removeImage("b", "none");
    expect(memos.removedImages).toBeNull();
    memos.removeImage("b", "i1");
    memos.removeImage("b", "i1");
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i1"] });
    memos.undoRemoveImages();
    expect(inList(memos, "b")).toEqual({
      ...writtenAt("b", 2, "本文"),
      images: [I1, I2],
    });
    await idle();
    expect(await getOutbox()).toEqual([]);
  });

  it("ないメモの画像を外そうとしても、何もしない", async () => {
    const { memos, getOutbox } = await loadWith();
    memos.removeImage("none", "i1");
    expect(memos.removedImages).toBeNull();
    await idle();
    expect(await getOutbox()).toEqual([]);
  });

  it("続けて外したら、そこから数え直す。止めている間は過ぎず、やめたら初めから数える", async () => {
    const { memos, UNDO_OFFER_MS } = await loadWith();
    memos.removeImage("b", "i1");
    await advanceClock(UNDO_OFFER_MS - 1);
    memos.removeImage("b", "i2");
    await advanceClock(UNDO_OFFER_MS - 1);
    memos.holdRemovedImages();
    await advanceClock(UNDO_OFFER_MS);
    expect(memos.removedImages).not.toBeNull();
    memos.releaseRemovedImages();
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(memos.removedImages).not.toBeNull();
    await advanceClock(1);
    expect(memos.removedImages).toBeNull();
  });

  it("ほかのメモの画像を外したら、前のメモの分はすぐ外し、後のメモの分だけを元に戻せる", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i1");
    memos.removeImage("a", "a1");
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I2, I3]);
    memos.undoRemoveImages();
    expect([imageIds(memos), imageIds(memos, "a")]).toEqual([["i2", "i3"], ["a1"]]);
  });

  it("元に戻せる間に付け足しても、元の並びに戻せる", async () => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    const attaching = memos.addImages("b", [attached("x")]);
    // 端末に書き終えるまでは、外した画像も、付け足した画像も出さず、付け足した画像の場所だけを空けておく
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    expect(memos.hiddenImageCount("b")).toBe(1);
    await attaching;
    expect(imageIds(memos)).toEqual(["i1", "i3", expect.any(String)]);
    memos.undoRemoveImages();
    expect(imageIds(memos)).toEqual(["i1", "i2", "i3", expect.any(String)]);
  });

  it("外した分を除いて上限を数え、付け足して、戻すと上限を超えるようになったら、本当に外す", async () => {
    const full = Array.from({ length: MAX_IMAGES }, (_, i) => memoImage(`f${i}`));
    const { memos, getMemo } = await loadWith(full);
    memos.removeImage("b", "f0");
    memos.removeImage("b", "f1");
    expect(memos.imageCount("b")).toBe(MAX_IMAGES - 2);
    const attaching = memos.addImages("b", [attached("x"), attached("y"), attached("z")]);
    expect(memos.removedImages).toBeNull();
    expect(await attaching).toBe(1);
    await idle();
    expect((await getMemo("b"))!.images).toHaveLength(MAX_IMAGES);
    expect((await getMemo("b"))!.images.slice(0, MAX_IMAGES - 2)).toEqual(full.slice(2));
  });

  it("戻しても上限ちょうどなら、付け足した後も元に戻せる", async () => {
    const { memos } = await loadWith(
      Array.from({ length: MAX_IMAGES - 1 }, (_, i) => memoImage(`f${i}`)),
    );
    memos.removeImage("b", "f0");
    await memos.addImages("b", [attached("x")]);
    memos.undoRemoveImages();
    expect(imageIds(memos)).toHaveLength(MAX_IMAGES);
    expect(imageIds(memos)[0]).toBe("f0");
  });

  it("画面が裏に回ると、その場で本当に外す", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i2");
    browser.setVisibility("hidden");
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
    expect(memos.removedImages).toBeNull();
  });

  it("画面を閉じる・読み込み直すときは、保存せずに隠したままにし、取り消しは終える(ほかの端末で消された本文や画像が分からず、外すとメモが空になることがあるため)", async () => {
    const { memos, getMemo, getOutbox } = await loadWith();
    memos.removeImage("b", "i2");
    browser.dispatch("pagehide");
    browser.setVisibility("hidden");
    await idle();
    expect(memos.removedImages).toBeNull();
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    expect((await getMemo("b"))!.images).toEqual([I1, I2, I3]);
    expect(await getOutbox()).toEqual([]);
    // 閉じずに戻ってきたら(ブラウザの「戻る」等)、次に受け取った後に外す
    await memos.finishRemoval();
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
  });

  it("サインアウトの前(saveAllTabs)にも、その場で本当に外す", async () => {
    const { memos, getOutbox, helpers } = await loadWith();
    memos.removeImage("b", "i2");
    expect(await memos.saveAllTabs()).toEqual([]);
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
  });

  it("メモをゴミ箱に入れたら、本当に外す。戻したメモに、外した画像は付いていない", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i2");
    memos.moveToTrash("b");
    expect(memos.removedImages).toBeNull();
    memos.undoTrash();
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
  });

  describe("その間に、ほかの端末・タブでメモが変わったとき", () => {
    const arrive = (memos: Memos, fields: Partial<Memo>) =>
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, "本文"), images: [I1, I2, I3], ...fields }],
        deleted: [],
      });

    it("届いた本文・画像を出したまま、外した画像を隠し、元に戻すと、届いた並びに戻す", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { body: "届いた", images: [I3, I2, memoImage("new"), I1] });
      expect(inList(memos, "b")!.body).toBe("届いた");
      expect(imageIds(memos)).toEqual(["i3", "new", "i1"]);
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual(["i3", "i2", "new", "i1"]);
    });

    it("時間が過ぎて外すときも、届いた画像は残す", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { images: [I1, I2, I3, memoImage("new")] });
      await advanceClock(UNDO_OFFER_MS);
      expect(imageIds(memos)).toEqual(["i1", "i3", "new"]);
    });

    it("外した画像がほかでも外された・メモが完全に消されたら、取り消しの表示を消す(戻すものがないため)", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      memos.removeImage("b", "i3");
      arrive(memos, { images: [I1, I3] });
      // 残っている分だけを、元に戻せるものとして数える
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i3"] });
      arrive(memos, { images: [I1] });
      expect(memos.removedImages).toBeNull();
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({ saved: [], deleted: ["b"] });
      expect(memos.removedImages).toBeNull();
    });

    it("ゴミ箱に入れられたら、本当に外す", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { trashedAt: NOW });
      expect(memos.removedImages).toBeNull();
      expect(memos.trashed[0].images).toEqual([I1, I3]);
    });

    it("中身がその画像だけのメモがゴミ箱に入れられたら、画像を付けたままにする(ゴミ箱から戻せるように)", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      arrive(memos, { body: "", images: [I1], trashedAt: NOW });
      expect(memos.removedImages).toBeNull();
      expect(memos.trashed[0].images).toEqual([I1]);
    });
  });

  it("ほかのメモをゴミ箱に入れても、ほかの端末で消されても、元に戻せるまま", async () => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    memos.moveToTrash("a");
    memos.applyOutsideChanges({ saved: [], deleted: ["a"] });
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i2"] });
  });

  it("ほかの空のメモから離れても、そのメモはゴミ箱に入れない", async () => {
    const { memos } = await loadWith([], "");
    memos.removeImage("a", "a1");
    expect(memos.trashEmptied("b")).toBe(false);
    expect(ids(memos.list)).toEqual(["b", "a"]);
  });

  describe("本当に外す前に、読み込み直した・閉じたとき", () => {
    // 閉じて、読み込み直す(控えは、本物と同じく localStorage に残る)
    async function reloaded(images: MemoImage[], body: string, remove: (memos: Memos) => void) {
      const { memos } = await loadWith(images, body);
      remove(memos);
      browser.dispatch("pagehide");
      await idle();
      const kept = localStorage;
      vi.resetModules();
      const again = await load();
      vi.stubGlobal("localStorage", kept);
      await again.memos.load();
      return again;
    }

    it("外した画像を、続きから隠し、受け取り終えたら外して保存する。控えは、書き終えるまで残す", async () => {
      const { memos, getMemo } = await reloaded([I1, I2, I3], "本文", (memos) => {
        memos.removeImage("b", "i2");
        memos.removeImage("b", "i3");
      });
      expect(imageIds(memos)).toEqual(["i1"]);
      expect(memos.removedImages).toBeNull();
      memos.updateBody("b", "編集");
      memos.blurBody("b");
      browser.setVisibility("hidden");
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1, I2, I3]);
      await memos.finishRemoval();
      expect(localStorage.getItem("meep:removed-images")).not.toBeNull();
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(localStorage.getItem("meep:removed-images")).toBeNull();
    });

    it("その間にほかの端末で付いた画像は残す", async () => {
      const { memos, getMemo, applyRemoteMemos } = await reloaded([I1, I2], "本文", (memos) =>
        memos.removeImage("b", "i2"),
      );
      const arrived = { ...writtenAt("b", 2, "本文"), images: [I1, I2, I3], deletedAt: null };
      await memos.applyReceived(await applyRemoteMemos([arrived], 1), false);
      await memos.finishRemoval();
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1, I3]);
    });

    it("受け取る前に、続けて外したら、ふだんと同じく、画面が裏に回ったときに合わせて外す", async () => {
      const { memos, getMemo } = await reloaded([I1, I2, I3], "本文", (memos) =>
        memos.removeImage("b", "i2"),
      );
      memos.removeImage("b", "i3");
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i3"] });
      browser.setVisibility("hidden");
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
    });

    it("元に戻していたら、外さない", async () => {
      const { memos } = await reloaded([I1, I2], "本文", (memos) => {
        memos.removeImage("b", "i2");
        memos.undoRemoveImages();
      });
      expect(imageIds(memos)).toEqual(["i1", "i2"]);
    });

    it("空になって入れたゴミ箱から戻した画像は、その後に本文を書いていても、外さない", async () => {
      const { memos } = await reloaded([I1], "", (memos) => {
        memos.removeImage("b", "i1");
        memos.trashEmptied("b");
        memos.undoTrash();
        memos.updateBody("b", "書き足した");
      });
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("もう外れていた画像の控えなら、メモを書き直さない(ほかの端末で外された等)", async () => {
      const { memos, getOutbox } = await reloaded([I1], "本文", () =>
        localStorage.setItem("meep:removed-images", JSON.stringify({ memoId: "b", ids: ["i2"] })),
      );
      await memos.finishRemoval();
      await idle();
      expect(inList(memos, "b")!.updatedAt).toBe(2);
      expect(await getOutbox()).toEqual([]);
    });

    it("中身がその画像だけのメモには、付けたままにする", async () => {
      const { memos } = await reloaded([I1], "", (memos) => memos.removeImage("b", "i1"));
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("もうないメモの控えなら、何も外さずに捨てる。受け取り終えるのも待たない", async () => {
      const { memos } = await reloaded([I1, I2], "本文", (memos) => {
        memos.removeImage("b", "i2");
        localStorage.setItem(
          "meep:removed-images",
          localStorage.getItem("meep:removed-images")!.replace('"b"', '"none"'),
        );
      });
      expect(imageIds(memos)).toEqual(["i1", "i2"]);
      expect(localStorage.getItem("meep:removed-images")).toBeNull();
      expect(memos.removalWaits).toBe(false);
    });
  });

  it.each([
    ["画面が裏に回って", () => browser.setVisibility("hidden")],
    ["ゴミ箱に入れて", (memos: Memos) => memos.moveToTrash("b")],
  ])("%s外したときは、控えを、端末に書き終えるまで残し、書き終えたら消す", async (_, commit) => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    commit(memos);
    expect(localStorage.getItem("meep:removed-images")).not.toBeNull();
    await idle();
    expect(localStorage.getItem("meep:removed-images")).toBeNull();
  });

  it("先に始めた本文の保存が終わっても、画像を書き終えるまで、控えを残す", async () => {
    const { memos, SAVE_DELAY_MS } = await loadWith();
    const kept: boolean[] = [];
    vi.spyOn(browser.otherTabs.posted, "push").mockImplementation(() => {
      kept.push(localStorage.getItem("meep:removed-images") !== null);
      return kept.length;
    });
    memos.updateBody("b", "編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    memos.removeImage("b", "i2");
    browser.setVisibility("hidden");
    await idle();
    expect(kept).toEqual([true, true]);
    expect(localStorage.getItem("meep:removed-images")).toBeNull();
  });

  it("端末に書けなかった画像を外していたら、書けなかったと分かったときに、取り消しの表示を消す", async () => {
    const { memos, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("x");
    const { id } = memos.add("本文", null, [attached("x"), attached("y")]);
    memos.removeImage(id, "x");
    await idle();
    expect(memos.removedImages).toBeNull();
    expect(imageIds(memos, id)).toEqual(["y"]);
  });

  it("取り消しの表示の変化が、画面に伝わる", async () => {
    const { memos, watch, flushSync, UNDO_OFFER_MS } = await loadWith();
    const seen = watch(() => `${memos.removedImages?.ids.length ?? 0},${imageIds(memos).length}`);
    memos.removeImage("b", "i2");
    flushSync();
    memos.undoRemoveImages();
    flushSync();
    memos.removeImage("b", "i1");
    flushSync();
    // 続けて外した
    memos.removeImage("b", "i3");
    flushSync();
    await advanceClock(UNDO_OFFER_MS);
    flushSync();
    expect(seen).toEqual(["0,3", "1,2", "0,3", "1,2", "2,1", "0,1"]);
  });

  it("ほかのメモの変更が届いても、取り消しの表示は変わらない(知らせを出し直さないように)", async () => {
    const { memos, watch, flushSync } = await loadWith();
    memos.removeImage("b", "i1");
    const seen = watch(() => memos.removedImages);
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "届いた")], deleted: [] });
    flushSync();
    expect(seen).toHaveLength(1);
  });

  it("中身がその画像だけのメモでも、取り消しの時間が過ぎたことが、画面に伝わる", async () => {
    const { memos, watch, flushSync, UNDO_OFFER_MS } = await loadWith([I1], "");
    const seen = watch(() => memos.removedImages !== null);
    memos.removeImage("b", "i1");
    flushSync();
    await advanceClock(UNDO_OFFER_MS);
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });

  describe("中身がその画像だけのメモ", () => {
    it("取り消しの時間が過ぎても、画面を閉じても、保存されたメモからは外さない(戻せない形で失わないように)", async () => {
      const { memos, getMemo, getOutbox, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      browser.dispatch("pagehide");
      await idle();
      expect(memos.removedImages).toBeNull();
      // 取り消しを出し終えた後は、戻さない
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual([]);
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(await getOutbox()).toEqual([]);
    });

    it.each([
      ["取り消しを出している間", false],
      ["取り消しの時間が過ぎた後", true],
    ])(
      "空のまま離れたら(%s)、画像ごとゴミ箱に入れ、取り消しを出す。「元に戻す」は選ばない",
      async (_, expired) => {
        const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
        const wait = expired ? UNDO_OFFER_MS : 0;
        memos.removeImage("b", "i1");
        await advanceClock(wait);
        expect(memos.trashEmptied("b")).toBe(true);
        expect(memos.removedImages).toBeNull();
        expect([memos.justTrashed, memos.undoTakesFocus]).toEqual(["b", false]);
        expect(ids(memos.list)).toEqual(["a"]);
        await idle();
        expect(await getMemo("b")).toMatchObject({ images: [I1], trashedAt: NOW + wait });
        memos.undoTrash();
        expect(imageIds(memos)).toEqual(["i1"]);
      },
    );

    it("自分でゴミ箱に入れても、画像は付いたまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.moveToTrash("b");
      expect(memos.trashed[0].images).toEqual([I1]);
    });

    it("空のまま離れてゴミ箱に入れた後に、ほかのメモを自分でゴミ箱に入れたら、「元に戻す」を選ぶ", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.trashEmptied("b");
      expect(memos.undoTakesFocus).toBe(false);
      memos.moveToTrash("a");
      expect(memos.undoTakesFocus).toBe(true);
    });

    it("長すぎて保存されない本文を書いていても、空とみなして外さない(端末には、空の本文が残るため)。短くしたら外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "x".repeat(MAX_BODY_LENGTH + 1));
      await advanceClock(UNDO_OFFER_MS);
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1] });
      memos.updateBody("b", "短い");
      memos.blurBody("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "短い", images: [] });
    });

    it("長すぎる本文を書いたままゴミ箱に入れたら、画像を付けたままにする", async () => {
      const { memos, getMemo } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "x".repeat(MAX_BODY_LENGTH + 1));
      memos.moveToTrash("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1], trashedAt: NOW });
    });

    it("時間が過ぎた後に付けた画像を端末に書けなければ、外さずに隠したままにする", async () => {
      const { memos, getMemo, helpers, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      silenceErrors();
      helpers.failImageWrites("x");
      memos.addImages("b", [attached("x")]);
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(memos.trashEmptied("b")).toBe(true);
    });

    it.each([
      ["画像が届いたら", { images: [I1, I2] }],
      ["本文が届いたら(変換中で、まだ出していなくても)", { body: "届いた", images: [I1] }],
    ])("時間が過ぎた後に、ほかから%s、そこで本当に外す", async (_, fields) => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.startConversion("b");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), ...fields }],
        deleted: [],
      });
      await idle();
      expect((await getMemo("b"))!.images).not.toContainEqual(I1);
    });

    const N = (n: number) => Array.from({ length: n }, (_, i) => memoImage(`f${i}`));
    it.each([
      ["その間に画面が裏に回っても", 1, () => browser.setVisibility("hidden")],
      ["その間に取り消しの時間が過ぎても", 1, (_: Memos, ms: number) => vi.advanceTimersByTime(ms)],
      ["その間にほかのメモの画像を外しても", 1, (memos: Memos) => memos.removeImage("a", "a1")],
      ["戻すと上限を超えていても", MAX_IMAGES, () => {}],
    ])(
      "代わりに付けた画像を端末に書けなければ、%s、外した画像を失わない",
      async (_, count, meanwhile) => {
        const { memos, getMemo, helpers, UNDO_OFFER_MS } = await loadWith(N(count), "");
        for (const { id } of N(count)) memos.removeImage("b", id);
        silenceErrors();
        helpers.failImageWrites("x");
        memos.addImages("b", [attached("x")]);
        meanwhile(memos, UNDO_OFFER_MS);
        await idle();
        expect((await getMemo("b"))!.images).toEqual(N(count));
      },
    );

    it.each([
      ["", false],
      ["(1枚を端末に書けなくても、書けなかった画像を指さない)", true],
    ])(
      "上限の枚数を外して付け直したら、書き終えた後に、外した画像を本当に外す%s",
      async (_, fails) => {
        const { memos, getMemo, helpers } = await loadWith(N(MAX_IMAGES), "");
        for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
        if (fails) {
          silenceErrors();
          helpers.failImageWrites("x");
        }
        memos.addImages("b", fails ? [attached("x"), attached("y")] : [attached("x")]);
        expect(memos.removedImages).toBeNull();
        await idle();
        expect((await getMemo("b"))!.images).toEqual(inList(memos, "b")!.images);
        expect(imageIds(memos)).toHaveLength(1);
      },
    );

    it("付け直した画像の1枚を端末に書けず、メモを書き直す前に、ほかのメモの画像を外しても、付け直した画像だけを残す", async () => {
      const { memos, getMemo, helpers } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      silenceErrors();
      helpers.failImageWrites("x");
      memos.addImages("b", [attached("x"), attached("y")]);
      memos.removeImage("a", "a1");
      await idle();
      expect((await getMemo("b"))!.images).toHaveLength(1);
    });

    it("代わりに付けた画像を書いている間に、ほかのメモの画像を外しても、その取り消しは出したまま", async () => {
      const { memos, getMemo } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.addImages("b", [attached("x")]);
      memos.removeImage("a", "a1");
      await idle();
      expect(memos.removedImages).toEqual({ memoId: "a", ids: ["a1"] });
      expect((await getMemo("a"))!.images).toEqual([memoImage("a1")]);
    });

    it("画面が裏に回った後、代わりの画像を書き終える前に元に戻してまた外しても、その取り消しは出したまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.addImages("b", [attached("x")]);
      browser.setVisibility("hidden");
      memos.undoRemoveImages();
      memos.removeImage("b", "i1");
      await idle();
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i1"] });
    });

    it("取り消しの時間が過ぎた後に、付けた画像を外したら、その画像だけを元に戻せる。前に外した画像は、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      await memos.addImages("b", [attached("x")]);
      const [x] = imageIds(memos);
      memos.removeImage("b", x);
      expect(memos.removedImages).toEqual({ memoId: "b", ids: [x] });
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual([x]);
      await idle();
      expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual([x]);
    });

    it("取り消しの時間が過ぎた後に、付けた画像を書き終える前に外しても、元に戻せば、前に外した画像だけを本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.addImages("b", [attached("x")]);
      memos.removeImage("b", "x");
      await idle();
      expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual(["i1", "x"]);
      memos.undoRemoveImages();
      await idle();
      expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual(["x"]);
    });

    it("上限の枚数を全て外し、取り消しの時間が過ぎた後に離れても、全ての画像ごとゴミ箱に入れる", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      await advanceClock(UNDO_OFFER_MS);
      expect(memos.trashEmptied("b")).toBe(true);
      expect(memos.trashed[0].images).toEqual(N(MAX_IMAGES));
      await idle();
      expect((await getMemo("b"))!.images).toEqual(N(MAX_IMAGES));
    });

    it("上限の枚数を外して付け直し、それも外して離れたら、付け直した画像ごとゴミ箱に入れる(前の分は、もう端末にないため)", async () => {
      const { memos, getMemo } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      await memos.addImages("b", [attached("x"), attached("y")]);
      const added = imageIds(memos);
      for (const id of added) memos.removeImage("b", id);
      await idle();
      expect(memos.trashEmptied("b")).toBe(true);
      await idle();
      expect(memos.trashed[0].images.map(({ id }) => id)).toEqual(added);
      expect((await getMemo("b"))!.images).toEqual(memos.trashed[0].images);
    });

    // いくつかの端末で付けた画像が合わさると、上限を超える
    it("上限を超えて付いていた画像を、全部外してゴミ箱に入れたら、画像ごと入れる", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith(N(MAX_IMAGES + 1), "");
      for (const { id } of N(MAX_IMAGES + 1)) memos.removeImage("b", id);
      await advanceClock(UNDO_OFFER_MS);
      expect(memos.trashEmptied("b")).toBe(true);
      await idle();
      expect(memos.trashed[0].images).toEqual(N(MAX_IMAGES + 1));
      expect((await getMemo("b"))!.images).toEqual(N(MAX_IMAGES + 1));
    });

    it("上限の枚数を外して付け直し、書き終える前にゴミ箱に入れても、上限を超えない", async () => {
      const { memos, getMemo } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      memos.addImages("b", [attached("x")]);
      memos.moveToTrash("b");
      await idle();
      expect(memos.trashed[0].images).toHaveLength(1);
      expect((await getMemo("b"))!.images).toEqual(memos.trashed[0].images);
    });

    it("取り消しの時間が過ぎた後に、ほかでその画像も外されたら、ゴミ箱に入れない(戻す中身がないため)", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.applyOutsideChanges({ saved: [writtenAt("b", 2, "")], deleted: [] });
      expect(memos.trashEmptied("b")).toBe(false);
    });

    it("外した後に、ほかで本文を消されて、その画像だけが中身になったら、画像をまた出す(選んでいない空のカードを残さないように)", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1]);
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), images: [I1] }],
        deleted: [],
      });
      expect(imageIds(memos)).toEqual(["i1"]);
      expect(memos.removedImages).toBeNull();
      await advanceClock(UNDO_OFFER_MS);
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("空のまま隠している間に、ほかから変わりのない知らせが届いても、隠したまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), images: [I1] }],
        deleted: [],
      });
      expect(imageIds(memos)).toEqual([]);
    });

    it("時間が過ぎた後に、本文を書いても、消して離れたら、画像ごとゴミ箱に入れる(戻せない形で失わないように)", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.updateBody("b", "a");
      await idle();
      memos.updateBody("b", "");
      memos.blurBody("b");
      await idle();
      expect(memos.trashEmptied("b")).toBe(true);
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1] });
    });

    it("時間が過ぎた後に、本文を書いて欄から離れたら、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", " ");
      await advanceClock(UNDO_OFFER_MS);
      expect((await getMemo("b"))!.images).toEqual([I1]);
      memos.updateBody("b", "書いた");
      memos.blurBody("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "書いた", images: [] });
    });

    it("元に戻せる間に本文を書いても、時間が過ぎるまでは元に戻せる", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "書いた");
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("時間が過ぎた後に、画像を付けたら、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.addImages("b", [attached("x")]);
      await idle();
      expect((await getMemo("b"))!.images).toEqual(inList(memos, "b")!.images);
      expect(imageIds(memos)).toHaveLength(1);
    });

    it("時間が過ぎた後に、ほかのメモに画像を付けても、外した画像は隠したまま", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.addImages("a", [attached("x")]);
      expect(imageIds(memos)).toEqual([]);
    });

    it("変換中に届いた本文があれば(まだ出していない)、空とはみなさず、外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.startConversion("b");
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, "届いた"), images: [I1] }],
        deleted: [],
      });
      await advanceClock(UNDO_OFFER_MS);
      expect((await getMemo("b"))!.images).toEqual([]);
    });
  });
});
