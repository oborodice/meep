import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { commitComposition, pressKeyWhileComposing, startComposing } from "../../test/ime";
import { EditHistory, PAUSE_MS } from "./edit-history.svelte";

let textarea: HTMLTextAreaElement;
let history: EditHistory;
let detach: () => void;

beforeEach(() => {
  textarea = document.body.appendChild(document.createElement("textarea"));
  history = new EditHistory();
  detach = history.attach(textarea);
  textarea.focus();
  // 区切りの時計は、偽にして進める。本物だと、PC が忙しくて打つ間が空いたときに、続けて打った分が区切られてしまう
  useFakeTimeouts();
});

afterEach(() => {
  detach();
  textarea.remove();
});

// 手が止まったとみなされるまで、時計を進める
const pause = () => vi.advanceTimersByTime(PAUSE_MS);

// 日本語を本物の変換で打って確定し、確定の後の区切りを待つ
async function type(reading: string, text: string) {
  await startComposing(reading);
  await commitComposition(text);
  await settle();
}

// 日本語を確定する(本物の変換の代わりに、知らせを順に送る。Chromium の本物の変換では起きない順を試すため)
function compose(text: string) {
  const start = textarea.selectionStart;
  textarea.dispatchEvent(new CompositionEvent("compositionstart"));
  textarea.dispatchEvent(
    new InputEvent("beforeinput", {
      inputType: "insertCompositionText",
      data: text,
      cancelable: false,
    }),
  );
  textarea.setRangeText(text, start, textarea.selectionEnd, "end");
  textarea.dispatchEvent(
    new InputEvent("input", { inputType: "insertCompositionText", data: text }),
  );
  textarea.dispatchEvent(new CompositionEvent("compositionend", { data: text }));
}

// 確定の後の区切りまで、時計を進める
const settle = () => vi.advanceTimersByTime(0);

describe("区切り方", () => {
  it("続けて打った分は、1回でまとめて戻し、打つ前のカーソルの位置に戻す", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    expect(textarea.value).toBe("");
    expect(textarea.selectionStart).toBe(0);
  });

  it("手が0.5秒止まったら区切る", async () => {
    await userEvent.keyboard("abc");
    await pause();
    await userEvent.keyboard("def");
    history.undo();
    expect(textarea.value).toBe("abc");
    history.undo();
    expect(textarea.value).toBe("");
  });

  it("改行は、それだけで1回分にする", async () => {
    await userEvent.keyboard("abc{Enter}def");
    history.undo();
    expect(textarea.value).toBe("abc\n");
    history.undo();
    expect(textarea.value).toBe("abc");
    history.undo();
    expect(textarea.value).toBe("");
  });

  // 貼り付け・落とすは文字を足し、切り取りは選んだ文字を消す(ここでは、どれも足す形で試す。区切りは、入力の種類で決まるため)
  it.each(["insertFromPaste", "insertFromDrop", "deleteByCut"])(
    "%s は、それだけで1回分にする",
    async (inputType) => {
      await userEvent.keyboard("abc");
      textarea.dispatchEvent(new InputEvent("beforeinput", { inputType, data: "XYZ" }));
      textarea.setRangeText("XYZ", 3, 3, "end");
      textarea.dispatchEvent(new InputEvent("input", { inputType, data: "XYZ" }));
      await userEvent.keyboard("def");
      history.undo();
      expect(textarea.value).toBe("abcXYZ");
      history.undo();
      expect(textarea.value).toBe("abc");
    },
  );

  it.each(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"])(
    "%s でカーソルを動かしたら区切る",
    async (key) => {
      await userEvent.keyboard(`abc{${key}}d`);
      history.undo();
      expect(textarea.value).not.toContain("d");
      expect(textarea.value).toHaveLength(3);
    },
  );

  it("押してカーソルを動かしたら区切る", async () => {
    await userEvent.keyboard("abc");
    textarea.dispatchEvent(new PointerEvent("pointerdown"));
    await userEvent.keyboard("d");
    history.undo();
    expect(textarea.value).toBe("abc");
  });

  it("日本語は、確定するたびに区切る(手を止めずに続けて変換しても)", async () => {
    await type("きょうは", "今日は");
    await type("はれ", "晴れ");
    history.undo();
    expect(textarea.value).toBe("今日は");
    history.undo();
    expect(textarea.value).toBe("");
  });

  it("文字を打ってすぐ変換を始めたら、途中で手が止まっても、確定までを同じ1回分にする", async () => {
    await userEvent.keyboard("ab");
    await startComposing("に");
    await pause();
    await commitComposition("日本");
    await settle();
    expect(textarea.value).toBe("ab日本");
    history.undo();
    expect(textarea.value).toBe("");
  });

  it("確定した後に続けて打った文字は、別の1回分にする", async () => {
    await type("にほん", "日本");
    await userEvent.keyboard("abc");
    history.undo();
    expect(textarea.value).toBe("日本");
  });

  it("確定のキーを押さずに次の変換を始めても、確定した所で区切る", async () => {
    await startComposing("きょうは");
    await commitComposition("今日は");
    // 区切りの時計が進む前に、次の変換が始まる
    await startComposing("は");
    await commitComposition("晴れ");
    await settle();
    history.undo();
    expect(textarea.value).toBe("今日は");
    history.undo();
    expect(textarea.value).toBe("");
  });

  it("変換の候補を矢印キーで選んでも、そこでは区切らない(確定までを1回分にする)", async () => {
    await pressKeyWhileComposing("きょう", "ArrowDown");
    await startComposing("今日");
    await commitComposition("今日");
    await settle();
    history.undo();
    expect(textarea.value).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("変換の途中で手が0.5秒止まっても区切らない(変換する前の読みに戻さないように)", async () => {
    for (const reading of ["に", "にほ", "にほん"]) {
      await startComposing(reading);
      await pause();
    }
    await commitComposition("日本");
    await settle();
    history.undo();
    expect(textarea.value).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("確定の直後に、確定した文字を入れ直されても、同じ1回分に入れる(入れ直すブラウザがあるため)", async () => {
    compose("今日は");
    textarea.dispatchEvent(
      new InputEvent("beforeinput", { inputType: "insertFromComposition", data: "今日は" }),
    );
    textarea.dispatchEvent(
      new InputEvent("input", { inputType: "insertFromComposition", data: "今日は" }),
    );
    await settle();
    history.undo();
    expect(textarea.value).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("覚えておくのは100回まで", async () => {
    for (let i = 0; i < 101; i++) await userEvent.keyboard("{Enter}");
    for (let i = 0; i < 101; i++) history.undo();
    // 一番古い1回は忘れている
    expect(textarea.value).toBe("\n");
  });
});

describe("やり直し", () => {
  it("取り消したものを、元に戻す", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    history.redo();
    expect(textarea.value).toBe("abc");
    expect(textarea.selectionStart).toBe(3);
  });

  it("何回分かを取り消してやり直した後も、1回ずつ取り消せる", async () => {
    await userEvent.keyboard("a{Enter}b");
    history.undo();
    history.undo();
    history.redo();
    history.redo();
    expect(textarea.value).toBe("a\nb");
    history.undo();
    expect(textarea.value).toBe("a\n");
    history.undo();
    expect(textarea.value).toBe("a");
  });

  it("取り消した後に打つと、やり直せなくなる", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    await userEvent.keyboard("x");
    expect(history.canRedo).toBe(false);
    history.redo();
    expect(textarea.value).toBe("x");
  });

  it("取り消した後に、空の欄で Backspace を押しても、やり直せる", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    await userEvent.keyboard("{Backspace}");
    expect([history.canUndo, history.canRedo]).toEqual([false, true]);
    history.redo();
    expect(textarea.value).toBe("abc");
  });

  it("打って消した(何も変わらない1回分が続いている)すぐ後にやり直して、続けて打っても、やり直した所に戻せる", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    await userEvent.keyboard("x{Backspace}");
    history.redo();
    await userEvent.keyboard("d");
    history.undo();
    expect(textarea.value).toBe("abc");
  });

  it("取り消した後に、変換を始めてやめても、やり直せる", async () => {
    await userEvent.keyboard("abc");
    history.undo();
    await startComposing("に");
    expect(history.canRedo).toBe(false);
    await startComposing("");
    await settle();
    expect(textarea.value).toBe("");
    expect([history.canUndo, history.canRedo]).toEqual([false, true]);
    history.redo();
    expect(textarea.value).toBe("abc");
  });
});

describe("取り消せるか・やり直せるか", () => {
  it("初めはどちらもできず、打つと取り消せ、取り消すとやり直せる", async () => {
    expect([history.canUndo, history.canRedo]).toEqual([false, false]);
    await userEvent.keyboard("a");
    expect([history.canUndo, history.canRedo]).toEqual([true, false]);
    history.undo();
    expect([history.canUndo, history.canRedo]).toEqual([false, true]);
  });

  it("できないときに頼まれても、何もしない", async () => {
    textarea.value = "abc";
    history.sync("abc");
    history.undo();
    history.redo();
    expect(textarea.value).toBe("abc");
  });
});

describe("キー", () => {
  it.each([
    ["Ctrl+Z", "{Control>}z{/Control}"],
    ["Cmd+Z", "{Meta>}z{/Meta}"],
  ])("%s で取り消す", async (_, keys) => {
    await userEvent.keyboard("abc");
    await userEvent.keyboard(keys);
    expect(textarea.value).toBe("");
  });

  it.each([
    ["Ctrl+Shift+Z", "{Control>}{Shift>}z{/Shift}{/Control}"],
    ["Ctrl+Y", "{Control>}y{/Control}"],
  ])("%s でやり直す", async (_, keys) => {
    await userEvent.keyboard("abc");
    history.undo();
    await userEvent.keyboard(keys);
    expect(textarea.value).toBe("abc");
  });

  it("Alt も一緒に押したときは、取り消さない(Alt を使う、ほかのキーの組み合わせを邪魔しないように)", async () => {
    await userEvent.keyboard("abc");
    await userEvent.keyboard("{Control>}{Alt>}z{/Alt}{/Control}");
    expect(history.canRedo).toBe(false);
  });

  it("ブラウザのメニュー等から頼まれた取り消し・やり直しも、この履歴を使う", async () => {
    await userEvent.keyboard("abc");
    const undo = new InputEvent("beforeinput", { inputType: "historyUndo", cancelable: true });
    textarea.dispatchEvent(undo);
    expect(undo.defaultPrevented).toBe(true);
    expect(textarea.value).toBe("");
    textarea.dispatchEvent(
      new InputEvent("beforeinput", { inputType: "historyRedo", cancelable: true }),
    );
    expect(textarea.value).toBe("abc");
  });
});

it("戻したら、打ったときと同じく入力として知らせる(保存と高さの合わせ直しが動くように)", async () => {
  await userEvent.keyboard("abc");
  const oninput = vi.fn();
  textarea.addEventListener("input", oninput);
  history.undo();
  expect(oninput).toHaveBeenCalledOnce();
});

describe("履歴を消す", () => {
  it("clear で、取り消しもやり直しも消す", async () => {
    await userEvent.keyboard("abc");
    await pause();
    await userEvent.keyboard("d");
    history.undo();
    history.clear();
    expect([history.canUndo, history.canRedo]).toEqual([false, false]);
  });

  it("打っている途中に消しても、続けて打ったときに、消した履歴を戻さない", async () => {
    // 改行で区切られた1回分がある後に、打って消し、1回分が続いているまま、本文を空にしておく
    await userEvent.keyboard("a{Enter}{Backspace}{Backspace}bc{Backspace}{Backspace}");
    history.clear();
    await userEvent.keyboard("x");
    history.undo();
    expect(textarea.value).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("本文がほかから書き換えられたと知らされたら、消す(前の本文に戻して、その変更を黙って消さないように)", async () => {
    await userEvent.keyboard("abc");
    textarea.value = "ほかの端末の本文";
    history.sync("ほかの端末の本文");
    expect(history.canUndo).toBe(false);
  });

  it("知らされた本文が、打った本文と同じなら消さない", async () => {
    await userEvent.keyboard("abc");
    history.sync("abc");
    expect(history.canUndo).toBe(true);
  });

  it("知らされる前に、書き換えられた本文に打ち始めても、前の履歴に戻さない", async () => {
    await userEvent.keyboard("abc");
    textarea.value = "ほかの端末の本文";
    await userEvent.keyboard("!");
    history.undo();
    expect(textarea.value).toBe("ほかの端末の本文");
    expect(history.canUndo).toBe(false);
  });
});
