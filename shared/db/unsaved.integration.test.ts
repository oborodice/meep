import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  applyRemoteMemos,
  applyRemoteCategories,
  getCategory,
  getOutbox,
  getUnsaved,
  keepUnsaved,
  onWriteFailed,
  putCategory,
  putImage,
  putMemo,
  takeUpUnsaved,
} from "../db";
import { category, remoteCategory, removeCategory, saveCategory } from "../test/categories";
import {
  deletedMemo,
  entry,
  failNextWrite,
  failWrites,
  getMemo,
  markAllSent,
  memo,
  remoteMemo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "../test/memos";
import { images } from "../test/images";
import { memoImage } from "../test/memo";
import { silenceErrors } from "../test/console";

// 画面がなくなる直前に残し(keepUnsaved)、画面がなくなった後か、次に開いたときに重ねる(takeUpUnsaved)
describe("保存し終えたと分かっていない文字", () => {
  const keepBody = (text = "打った本文", updatedAt = 10) =>
    keepUnsaved({ store: "memos", id: "a", text, updatedAt });
  const keepName = () =>
    keepUnsaved({ store: "categories", id: "c", text: "打った名前", updatedAt: 10 });

  it("本文だけを今の行に重ねて保存し、本文の変更として送信待ちに積む(ほかで戻したメモを、ゴミ箱に入れない等)", async () => {
    const current = memo("a", "前の本文", { trashedAt: 3, categoryId: "c", updatedAt: 5 });
    await saveMemoSent(current);
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect(await getMemo("a")).toEqual({ ...current, body: "打った本文", updatedAt: 10 });
    expect(await getOutbox()).toMatchObject([{ id: "a", changed: ["body", "updatedAt"] }]);
    expect(await getUnsaved()).toEqual([]);
  });

  it("2つのタブが同時に重ねても、片方だけが重ね、もう片方は失敗とはしない", async () => {
    const failed = vi.fn();
    onWriteFailed(failed);
    await saveMemoSent(memo("a"));
    keepBody();
    const both = await Promise.all([takeUpUnsaved("memos"), takeUpUnsaved("memos")]);
    expect(both.flat()).toEqual(["a"]);
    expect(failed).not.toHaveBeenCalled();
  });

  it("端末にないメモの文字が残っていても、同じ ID のメモを受け取れる", async () => {
    keepBody();
    await applyRemoteMemos([remoteMemo("a", "届いた本文")], 1);
    expect((await getMemo("a"))?.body).toBe("届いた本文");
  });

  it("まだ送っていない変更に、足し合わせて積む", async () => {
    await saveMemoSent(memo("a"));
    await putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"]);
    keepBody();
    await takeUpUnsaved("memos");
    expect(await getOutbox()).toMatchObject([{ changed: ["body", "updatedAt", "trashedAt"] }]);
  });

  it("行の方が後に直されていれば(画像を付けた等)、直した時刻は戻さない", async () => {
    await saveMemoSent(memo("a", "前の本文", { updatedAt: 20 }));
    keepBody();
    await takeUpUnsaved("memos");
    expect(await getMemo("a")).toEqual(memo("a", "打った本文", { updatedAt: 20 }));
  });

  it.each([
    ["本文を保存した(このタブ・ほかのタブで)", () => putMemo(memo("a", "新しい本文"), ["body"])],
    [
      "ほかの端末から違う本文を受け取った",
      () => applyRemoteMemos([remoteMemo("a", "新しい本文")], 1),
    ],
  ])("その後に%sら、残した本文は捨てる", async (_, write) => {
    await saveMemoSent(memo("a"));
    keepBody();
    await write();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect((await getMemo("a"))?.body).toBe("新しい本文");
  });

  it("ほかの項目の送っていない変更があり、受け取った行を使わないときも、本文が違えば、残した本文は捨てる(送ると、ほかの端末の新しい本文を戻すため)", async () => {
    await saveMemoSent(memo("a"));
    await putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"]);
    keepBody();
    await applyRemoteMemos([remoteMemo("a", "新しい本文")], 1);
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getOutbox()).toMatchObject([{ changed: ["trashedAt"] }]);
  });

  it.each([
    ["本文のほかの項目を保存して", () => putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"])],
    [
      "本文が同じままのメモを受け取って",
      () => applyRemoteMemos([{ ...remoteMemo("a"), categoryId: "c" }], 1),
    ],
    [
      "本文の送っていない変更があり、受け取った本文を使わなくて",
      async () => {
        await putMemo(memo("a", "先に打った本文"), ["body"]);
        keepBody();
        await applyRemoteMemos([remoteMemo("a", "サーバの本文")], 1);
      },
    ],
  ])("%sも、残した本文は重ねる", async (_, write) => {
    await saveMemoSent(memo("a"));
    keepBody();
    await write();
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect((await getMemo("a"))?.body).toBe("打った本文");
  });

  it("受け取り終えるまでは、行がなくても、残した本文・名前を捨てず、受け取った後に重ねる(データベースを消された後に直して、読み込み直したとき)", async () => {
    keepBody();
    keepName();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect(await getUnsaved()).toHaveLength(2);

    await applyRemoteMemos([remoteMemo("a")], 1);
    await applyRemoteCategories([remoteCategory("c")], 1);
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect(await takeUpUnsaved("categories")).toEqual(["c"]);
    expect((await getMemo("a"))?.body).toBe("打った本文");
    expect((await getCategory("c"))?.name).toBe("打った名前");
  });

  it("行がないまま残した本文・名前より、後に変わったものを受け取ったら、捨てる(ほかの端末で直した新しい文字を戻さないように)", async () => {
    keepBody();
    keepName();
    await applyRemoteMemos([{ ...remoteMemo("a"), updatedAt: 11 }], 1);
    await applyRemoteCategories([{ ...remoteCategory("c"), updatedAt: 11 }], 1);
    expect(await getUnsaved()).toEqual([]);
  });

  it("消したメモは戻さず、送信待ちも変えず、残した本文は捨てる", async () => {
    await applyRemoteMemos([], 0);
    const errors = vi.spyOn(console, "error");
    await saveMemoSent(memo("a"));
    await removeMemo("a");
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
    expect(await getUnsaved()).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  describe("空にして離れたメモ(leftEmpty)", () => {
    const leaveEmpty = (text?: string) =>
      keepUnsaved({
        store: "memos",
        id: "a",
        updatedAt: 10,
        leftEmpty: true,
        ...(text === undefined ? {} : { text }),
      });

    it("消してよければ消し、送信待ちに積む", async () => {
      await saveMemoSent(memo("a", " \n"));
      leaveEmpty();
      expect(await takeUpUnsaved("memos", { removesEmpty: true })).toEqual(["a"]);
      expect(await getMemo("a")).toBeUndefined();
      expect(await getOutbox()).toEqual([entry("a", "delete")]);
      expect(await getUnsaved()).toEqual([]);
    });

    it("空にしたことを保存し終えていなくても、消す", async () => {
      await saveMemoSent(memo("a", "前の本文"));
      leaveEmpty("");
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("時計の進んだ端末で前に書いたメモでも、消す(空にしたことを保存し終えていなくても)", async () => {
      await saveMemoSent(memo("a", "前の本文", { updatedAt: 11 }));
      leaveEmpty("");
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("まだ消すか決められなければ、空にしたことだけを重ね、次に消す", async () => {
      await saveMemoSent(memo("a", "前の本文"));
      leaveEmpty("");
      expect(await takeUpUnsaved("memos")).toEqual(["a"]);
      expect((await getMemo("a"))?.body).toBe("");
      expect(await getUnsaved()).toEqual([
        { store: "memos", id: "a", updatedAt: 10, leftEmpty: true },
      ]);
      await markAllSent();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("時計の進んだ端末で前に書いたメモでも、空にしたことだけを先に重ねた後に、消す", async () => {
      await saveMemoSent(memo("a", "前の本文", { updatedAt: 20 }));
      leaveEmpty("");
      await takeUpUnsaved("memos");
      await markAllSent();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("時計の進んだ端末で前に書いたメモに、空にしたことだけを先に重ねた後でも、ほかで書いて、また空にしていれば、消さない", async () => {
      await saveMemoSent(memo("a", "前の本文", { updatedAt: 20 }));
      leaveEmpty("");
      await takeUpUnsaved("memos");
      await markAllSent();
      // ほかで書いた本文は受け取らず、また空にした後だけを受け取った。その端末の時計は進んでいない
      const emptiedLater = { ...remoteMemo("a", ""), updatedAt: 11 };
      await applyRemoteMemos([emptiedLater], 1);
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect((await getMemo("a"))?.updatedAt).toBe(11);
    });

    it("離れた後に、時計の進んだ端末で画像を付けていれば、空にしたことだけを重ね、直した時刻は戻さない", async () => {
      const withImage = memo("a", "前の本文", { images: [memoImage("i")], updatedAt: 20 });
      await saveMemoSent(withImage);
      leaveEmpty("");
      await takeUpUnsaved("memos");
      expect(await getMemo("a")).toEqual({ ...withImage, body: "" });
    });

    it("まだ送っていない変更があれば、消さずに印を残す(受け取った行は重ねていないため、ほかの端末で付けた画像等を知らない)", async () => {
      await saveMemo(memo("a", ""));
      leaveEmpty();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(memo("a", ""));
      expect(await getUnsaved()).toMatchObject([{ id: "a", leftEmpty: true }]);
    });

    it.each([
      ["本文を保存していれば", () => putMemo(memo("a", "書き直した"), ["body"])],
      [
        "ほかの端末の本文を受け取っていれば",
        () => applyRemoteMemos([remoteMemo("a", "書き直した")], 1),
      ],
      [
        "画像を付けていれば",
        () => putMemo(memo("a", "", { images: [memoImage("i")] }), ["images"]),
      ],
    ])("その後に%s、消さない", async (_, write) => {
      await saveMemoSent(memo("a", ""));
      leaveEmpty();
      await write();
      await markAllSent();
      const written = await getMemo("a");
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(written);
    });

    it.each([
      ["保存していた", undefined],
      ["保存し終えていなかった", ""],
    ])(
      "離れた後に、ほかで書いて、また空にしていれば、消さない(そこで書き直している途中かもしれないため。離れる前に空にしたことは、%s)",
      async (_, text) => {
        const emptiedLater = memo("a", "", { updatedAt: 11 });
        await saveMemoSent(emptiedLater);
        leaveEmpty(text);
        expect(await takeUpUnsaved("memos", { removesEmpty: true })).toEqual([]);
        expect(await getMemo("a")).toEqual(emptiedLater);
        expect(await getUnsaved()).toEqual([]);
      },
    );

    it("離れる前に、ほかで本文が書かれていれば、消さず、空に戻しもしない", async () => {
      await saveMemoSent(memo("a", "ほかで書いた"));
      leaveEmpty();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(memo("a", "ほかで書いた"));
    });
  });

  it("空のメモでも、離れた印がなければ消さない(書き直そうと空にして、アプリに止められたメモのため)", async () => {
    await saveMemoSent(memo("a", "前の本文"));
    keepBody("");
    await takeUpUnsaved("memos", { removesEmpty: true });
    expect(await getMemo("a")).toEqual(memo("a", "", { updatedAt: 10 }));
  });

  it("行と同じ本文なら、何も変えず、送信待ちにも積まない", async () => {
    await saveMemoSent(memo("a", "打った本文"));
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getMemo("a")).toEqual(memo("a", "打った本文"));
    expect(await getOutbox()).toEqual([]);
  });

  it("重ねられなければ(容量の不足等)残し、次に重ねる", async () => {
    silenceErrors();
    await saveMemoSent(memo("a"));
    keepBody();
    failNextWrite();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect((await getMemo("a"))?.body).toBe("打った本文");
  });

  it("時刻を渡すと、それより後に打ったものだけを重ね、ほかは残す", async () => {
    await saveMemoSent(memo("a"));
    keepBody("打った本文", 10);
    expect(await takeUpUnsaved("memos", { typedAfter: 10 })).toEqual([]);
    expect(await takeUpUnsaved("memos", { typedAfter: 9 })).toEqual(["a"]);
  });

  it("重ねずに残すと決めたもの(except)は、残す", async () => {
    await saveMemoSent(memo("a"));
    keepBody();
    expect(await takeUpUnsaved("memos", { except: new Set(["a"]) })).toEqual([]);
    expect(await takeUpUnsaved("memos", { except: new Set(["b"]) })).toEqual(["a"]);
  });

  it("カテゴリの名前も、今の行に重ねて保存し、送信待ちに積む。メモのものとは別に重ねる", async () => {
    await applyRemoteCategories([remoteCategory("c", "前の名前")], 1);
    await saveMemoSent(memo("a"));
    keepBody();
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual(["c"]);
    expect(await getCategory("c")).toEqual({ ...category("c", "打った名前"), updatedAt: 10 });
    expect(await getOutbox()).toEqual([entry("c", "put", "categories")]);
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
  });

  it.each([
    ["保存した", () => putCategory(category("c", "新しい名前"), false)],
    ["新しいカテゴリとして保存した", () => putCategory(category("c", "新しい名前"), true)],
    [
      "ほかの端末から受け取った",
      () => applyRemoteCategories([remoteCategory("c", "新しい名前")], 2),
    ],
  ])("その後にカテゴリの名前を%sら、残した名前は捨てる", async (_, write) => {
    await applyRemoteCategories([remoteCategory("c", "前の名前")], 1);
    keepName();
    await write();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect((await getCategory("c"))?.name).toBe("新しい名前");
  });

  it("送っていない変更のあるカテゴリは、違う名前を受け取っても、残した名前を重ねる(丸ごと送るため、手元の名前が勝つ)", async () => {
    await saveCategory(category("c", "送っていない名前"));
    keepName();
    await applyRemoteCategories([remoteCategory("c", "ほかの端末の名前")], 1);
    expect(await takeUpUnsaved("categories")).toEqual(["c"]);
    expect((await getCategory("c"))?.name).toBe("打った名前");
  });

  it("カテゴリの行の方が後に変わっていれば、変えた時刻は戻さない", async () => {
    const current = category("c", "前の名前", { updatedAt: 20 });
    await applyRemoteCategories([{ ...current, deletedAt: null }], 1);
    keepName();
    await takeUpUnsaved("categories");
    expect(await getCategory("c")).toEqual({ ...current, name: "打った名前" });
  });

  it("付けた画像の中身を読み終えるのを待たずに残す(待つ間に画面がなくなると、残らないため)", async () => {
    const reading = Promise.withResolvers<void>();
    // 落ちたときも読み終え、後のテストを待たせない
    onTestFinished(() => reading.resolve());
    const unread = images("i");
    const read = unread.large.arrayBuffer.bind(unread.large);
    unread.large.arrayBuffer = () => reading.promise.then(read);
    const saving = putImage("i", unread);
    keepBody();

    // 同じタブの読み込みは画像を待つため、ほかのタブから見る
    vi.resetModules();
    const otherTab = await import("../db");
    await vi.waitFor(async () => expect(await otherTab.getUnsaved()).toHaveLength(1));
    // 書き終える前に終わると、次のテストの端末に書いてしまう
    reading.resolve();
    await saving;
  });

  it("残すのに失敗しても(容量の不足等)、記録するだけにする", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await saveMemoSent(memo("a"));
    const restore = failWrites();
    keepBody();
    await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
    restore();
    expect(await takeUpUnsaved("memos")).toEqual([]);
  });

  it("行と同じ名前なら、何も変えず、送信待ちにも積まない", async () => {
    await applyRemoteCategories([remoteCategory("c", "打った名前")], 1);
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });

  it.each([
    ["メモを消した", () => removeMemo("a")],
    ["メモが消されたと受け取った", () => applyRemoteMemos([deletedMemo("a")], 1)],
  ])(
    "%sら、残した本文も捨てる(サインアウトで、送れていないものとして数えないように)",
    async (_, remove) => {
      await saveMemoSent(memo("a"));
      keepBody();
      await remove();
      expect(await getUnsaved()).toEqual([]);
    },
  );

  it.each([
    ["メモの本文", keepBody, () => putMemo(memo("a", "打った本文"), ["body"])],
    ["カテゴリの名前", keepName, () => putCategory(category("c", "打った名前"), false)],
  ])("%sを、消された後に保存しようとしたときも、残した文字は捨てる", async (_, keep, save) => {
    await applyRemoteMemos([], 0);
    await applyRemoteCategories([], 0);
    keep();
    await save();
    expect(await getUnsaved()).toEqual([]);
  });

  it("カテゴリを消したら、残した名前も捨てる", async () => {
    await saveCategory(category("c"));
    keepName();
    await removeCategory("c");
    expect(await getUnsaved()).toEqual([]);
  });

  it("消したカテゴリは戻さず、残した名前は捨てる", async () => {
    await applyRemoteCategories([], 0);
    const errors = vi.spyOn(console, "error");
    await removeCategory("c");
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect(await getUnsaved()).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
  });
});
