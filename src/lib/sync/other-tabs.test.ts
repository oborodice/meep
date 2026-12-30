import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppliedChanges } from "#shared/db";
import { silenceErrors } from "#shared/test/console";
import { stubBrowser, type Browser } from "../../test/browser";
import { gate } from "../../test/gate";
import { connectOtherTabs } from "./other-tabs";

type Item = { id: string; body?: string };
const changes = (saved: Item[], deleted: string[] = []): AppliedChanges<Item> => ({
  saved,
  deleted,
});

let browser: Browser;
beforeEach(() => {
  browser = stubBrowser();
});

// 端末の行の代わり。読むたびに、今の中身から ID の合うものを返す
function readFrom(rows: Item[]) {
  return vi.fn(async (ids: string[]) => rows.filter((row) => ids.includes(row.id)));
}

// サーバから受け取り終えた端末(hasReceived で変える)で、つなぐ
function connect(
  read: (ids: string[]) => Promise<Item[]>,
  apply: (changes: AppliedChanges<Item>) => void,
  hasReceived = true,
) {
  return connectOtherTabs<Item>("test", read, async () => hasReceived, apply);
}

// 読み終えて、出し終えるまで待つ
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("ほかのタブからの知らせ", () => {
  it("知らせの ID の行を、端末から1度にまとめて読み直して出す", async () => {
    const apply = vi.fn();
    const read = readFrom([{ id: "a", body: "端末の本文" }, { id: "b" }]);
    connect(read, apply);
    browser.otherTabs.send({ saved: ["a", "b"], deleted: ["c"] });
    await settle();
    expect(read).toHaveBeenCalledExactlyOnceWith(["a", "b"]);
    expect(apply).toHaveBeenCalledExactlyOnceWith(
      changes([{ id: "a", body: "端末の本文" }, { id: "b" }], ["c"]),
    );
  });

  it("端末にない行は、その後で消されたため、消えたものとして出す", async () => {
    const apply = vi.fn();
    connect(readFrom([{ id: "a" }]), apply);
    browser.otherTabs.send({ saved: ["a", "gone"], deleted: [] });
    await settle();
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }], ["gone"]));
  });

  it("サーバから受け取り終えるまでは、端末にない行を、消えたものとしない。消えたと知らされたものは、消えたものとして出す", async () => {
    const apply = vi.fn();
    connect(readFrom([{ id: "a" }]), apply, false);
    browser.otherTabs.send({ saved: ["a", "missing"], deleted: ["gone"] });
    await settle();
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }], ["gone"]));
  });

  it("行を読み終えるのを待たずに、サーバから受け取り終えたかを確かめる(読んだ後に待つ間に、このタブで書いた行を、読んだ古い行で戻さないように)", async () => {
    const reading = gate();
    const hasReceived = vi.fn(async () => true);
    connectOtherTabs<Item>("test", () => reading.opened.then(() => []), hasReceived, vi.fn());
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    expect(hasReceived).toHaveBeenCalledOnce();
    reading.open();
  });

  it("消しただけの知らせは、端末を読まずに出す", async () => {
    const apply = vi.fn();
    const read = readFrom([]);
    connect(read, apply);
    browser.otherTabs.send({ saved: [], deleted: ["a"] });
    await settle();
    expect(read).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([], ["a"]));
  });

  it("前の知らせを読んでいる間に、後の知らせが届いても、届いた順に出す", async () => {
    const apply = vi.fn();
    let finishRead = () => {};
    const read = vi.fn(
      () => new Promise<Item[]>((resolve) => (finishRead = () => resolve([{ id: "a" }]))),
    );
    connect(read, apply);
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    browser.otherTabs.send({ saved: [], deleted: ["a"] });
    await settle();
    expect(apply).not.toHaveBeenCalled();

    finishRead();
    await settle();
    expect(apply.mock.calls).toEqual([[changes([{ id: "a" }])], [changes([], ["a"])]]);
  });

  it("前の知らせを読んでいる間に届いた知らせは、読み終えた後に、まとめて1度に出す", async () => {
    const apply = vi.fn();
    const first = gate();
    const rows = readFrom([{ id: "a" }, { id: "b" }, { id: "c" }]);
    const read = vi.fn(async (ids: string[]) => {
      if (ids.includes("a")) await first.opened;
      return rows(ids);
    });
    connect(read, apply);
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    browser.otherTabs.send({ saved: ["b"], deleted: ["x"] });
    browser.otherTabs.send({ saved: ["b", "gone"], deleted: [] });
    browser.otherTabs.send({ saved: ["c"], deleted: ["y"] });
    first.open();
    await settle();
    expect(read.mock.calls).toEqual([[["a"]], [["b", "gone", "c"]]]);
    expect(apply.mock.calls).toEqual([
      [changes([{ id: "a" }])],
      [changes([{ id: "b" }, { id: "c" }], ["x", "y", "gone"])],
    ]);
  });

  it("端末を読めなくても、後の知らせは出す", async () => {
    silenceErrors();
    const apply = vi.fn();
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("閉じた"))
      .mockResolvedValue([{ id: "b" }]);
    connect(read, apply);
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    browser.otherTabs.send({ saved: ["b"], deleted: [] });
    await settle();
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "b" }]));
  });
});

describe("show", () => {
  it("その ID の行を、端末から読み直してこのタブに出し、出し終えたら解決する。ほかのタブには知らせない", async () => {
    const apply = vi.fn();
    const otherTabs = connect(readFrom([{ id: "a", body: "端末" }]), apply);
    await otherTabs.show({ saved: ["a", "gone"], deleted: ["b"] });
    expect(apply).toHaveBeenCalledExactlyOnceWith(
      changes([{ id: "a", body: "端末" }], ["b", "gone"]),
    );
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("端末を読めなければ失敗し、後のものは出す", async () => {
    const apply = vi.fn();
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("閉じた"))
      .mockResolvedValue([{ id: "b" }]);
    const otherTabs = connect(read, apply);
    await expect(otherTabs.show({ saved: ["a"], deleted: [] })).rejects.toThrow("閉じた");
    await otherTabs.show({ saved: ["b"], deleted: [] });
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "b" }]));
  });
});

describe("前の知らせを読んでいる間の show", () => {
  // 前の知らせ(a)を読み終えるのを待たせ、その間に届いた知らせ(b と、消えた x)に、show(c)を重ねる
  async function showWhileReading(read: (ids: string[]) => Promise<Item[]>) {
    const apply = vi.fn();
    const first = gate();
    const otherTabs = connect(async (ids) => {
      if (!ids.includes("a")) return read(ids);
      await first.opened;
      return [];
    }, apply);
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    browser.otherTabs.send({ saved: ["b"], deleted: ["x"] });
    const shown = otherTabs.show({ saved: ["c"], deleted: [] });
    return { apply, first, shown };
  }

  it("届いていた知らせとまとめて出し、出し終えたら解決する", async () => {
    const second = gate();
    const { apply, first, shown } = await showWhileReading(async (ids) => {
      await second.opened;
      return ids.map((id) => ({ id }));
    });
    const done = vi.fn();
    void shown.then(done);
    first.open();
    await settle();
    expect(done).not.toHaveBeenCalled();

    second.open();
    await shown;
    expect(apply).toHaveBeenLastCalledWith(changes([{ id: "b" }, { id: "c" }], ["x"]));
  });

  it("端末を読めなければ失敗するが、消えたものは出す", async () => {
    silenceErrors();
    const { apply, first, shown } = await showWhileReading(() =>
      Promise.reject(new Error("閉じた")),
    );
    first.open();
    await expect(shown).rejects.toThrow("閉じた");
    expect(apply).toHaveBeenLastCalledWith(changes([], ["x"]));
  });
});

describe("afterShowing", () => {
  it("届いた知らせがなければ・出し終えていれば、その場で行う", async () => {
    const task = vi.fn();
    const otherTabs = connect(readFrom([{ id: "a" }]), vi.fn());
    otherTabs.afterShowing(task);
    expect(task).toHaveBeenCalledTimes(1);

    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    otherTabs.afterShowing(task);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("知らせを端末から読んでいる最中なら、後に待つ知らせがなくても、出し終えてから行う", async () => {
    const task = vi.fn();
    const reading = gate();
    const otherTabs = connect(() => reading.opened.then(() => [{ id: "a" }]), vi.fn());
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    otherTabs.afterShowing(task);
    await settle();
    expect(task).not.toHaveBeenCalled();
    reading.open();
    await settle();
    expect(task).toHaveBeenCalledOnce();
  });

  it("もう届いている知らせを、どれも出し終えてから行う。その最後のものを出し始めた後に届いた知らせは待たない", async () => {
    const order: string[] = [];
    const reads = [gate(), gate(), gate()];
    const waiting = reads.values();
    const otherTabs = connect(
      async (ids) => {
        await waiting.next().value?.opened;
        return ids.map((id) => ({ id }));
      },
      ({ saved }) => order.push(saved[0].id),
    );
    // 読み始める前に続けて届くと、1つにまとまるため、前のものを読み始めてから次を届ける
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    await settle();
    browser.otherTabs.send({ saved: ["b"], deleted: [] });
    otherTabs.afterShowing(() => order.push("task"));

    reads[0].open();
    await settle();
    expect(order).toEqual(["a"]);
    browser.otherTabs.send({ saved: ["c"], deleted: [] });
    reads[1].open();
    await settle();
    expect(order).toEqual(["a", "b", "task"]);
    reads[2].open();
    await settle();
    expect(order).toEqual(["a", "b", "task", "c"]);
  });

  it("端末を読めなかった知らせがあっても行う", async () => {
    silenceErrors();
    const task = vi.fn();
    const read = vi.fn().mockRejectedValue(new Error("閉じた"));
    const otherTabs = connect(read, vi.fn());
    browser.otherTabs.send({ saved: ["a"], deleted: [] });
    otherTabs.afterShowing(task);
    expect(task).not.toHaveBeenCalled();
    await settle();
    expect(task).toHaveBeenCalledOnce();
  });
});

describe("notify", () => {
  it("変わった・消えたものの ID を、ほかのタブに知らせる(このタブには出さない)", () => {
    const apply = vi.fn();
    const otherTabs = connect(readFrom([]), apply);
    otherTabs.notify({ saved: ["a"], deleted: ["b"] });
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: ["b"] }]);
    expect(apply).not.toHaveBeenCalled();
  });

  it("変更がなければ知らせない", () => {
    connect(readFrom([]), vi.fn()).notify({ saved: [], deleted: [] });
    expect(browser.otherTabs.posted).toEqual([]);
  });
});

describe("notifyEvenIfEmpty", () => {
  it("変更がなくても知らせる", () => {
    const otherTabs = connect(readFrom([]), vi.fn());
    otherTabs.notifyEvenIfEmpty({ saved: [], deleted: [] });
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: [] }]);
  });
});

describe("showEverywhere", () => {
  it("端末から読み直して出し、ほかのタブにも知らせる", async () => {
    const apply = vi.fn();
    const tabs = connect(readFrom([{ id: "a" }]), apply);
    await tabs.showEverywhere(["a"]);
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }]));
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });

  it("変わったものがなければ、出しも知らせもしない", async () => {
    const apply = vi.fn();
    await connect(readFrom([]), apply).showEverywhere([]);
    expect(apply).not.toHaveBeenCalled();
    expect(browser.otherTabs.posted).toEqual([]);
  });
});

describe("notifyIfWritten", () => {
  it("書き込み終えたら知らせ、書けなかったら知らせない", async () => {
    const otherTabs = connect(readFrom([]), vi.fn());
    otherTabs.notifyIfWritten(Promise.resolve(false), { saved: ["a"], deleted: [] });
    otherTabs.notifyIfWritten(Promise.resolve(true), { saved: [], deleted: ["b"] });
    await settle();
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });

  it("書けたかを返す(書けなければ書き直すため)", async () => {
    const otherTabs = connect(readFrom([]), vi.fn());
    const notice = { saved: ["a"], deleted: [] };
    expect(await otherTabs.notifyIfWritten(Promise.resolve(false), notice)).toBe(false);
    expect(await otherTabs.notifyIfWritten(Promise.resolve(true), notice)).toBe(true);
  });
});

describe("received", () => {
  it("サーバから受け取った変更を、端末を読み直さずにこのタブに出し、ほかのタブにも知らせる", () => {
    const apply = vi.fn();
    const read = readFrom([]);
    connect(read, apply).received(changes([{ id: "a" }]));
    expect(read).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }]));
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });

  it("変更がなければ、出すだけで知らせない", () => {
    const apply = vi.fn();
    connect(readFrom([]), apply).received(changes([]));
    expect(apply).toHaveBeenCalledOnce();
    expect(browser.otherTabs.posted).toEqual([]);
  });
});
