import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { borderContrast } from "../../test/color";
import { focusStandIn } from "../../test/stand-in";
import { setBrowserTextSize } from "../../test/text-size";
import { focusedOutsideInput } from "../../test/outside-input";
import { emulateTouchScreen, fakeTouchPointer, touchSize } from "../../test/touch";
import { animationsDone } from "../../test/wait";
import UndoNotice from "./UndoNotice.svelte";

// マウスが主の端末(PC)か。スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../focus/pointer", { spy: true });

const undoButton = page.getByRole("button", { name: "元に戻す" });

async function show({ text = "削除しました。", covered = false } = {}) {
  const [hold, release, onclick] = [vi.fn(), vi.fn(), vi.fn()];
  const { container } = await render(UndoNotice, { text, covered, hold, release, onclick });
  // 出るときの動き(小さい所から現れる)が終わってから測る
  await animationsDone(document.body);
  return { hold, release, onclick, container };
}

it("何をしたかを出し、「元に戻す」を押したら知らせる", async () => {
  const { onclick } = await show();
  await expect.element(page.getByText("削除しました。")).toBeVisible();
  await userEvent.click(undoButton);
  expect(onclick).toHaveBeenCalledOnce();
  focusStandIn();
});

// ボタンの中は知らせと同じ色のため、押せる所と分かるのは枠の線だけ
it.each(["light", "dark"])(
  "%s のテーマで、「元に戻す」の枠は、知らせの背景との比が3以上",
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    await show();
    expect(await borderContrast(undoButton.element())).toBeGreaterThanOrEqual(3);
  },
);

// 幅は、幅 320px・412px・400px のスマホでの、知らせの最も広い幅。18px の 266px は、文言に残る幅が 8rem に少し足りない
describe.each([
  [16, 272, "横"],
  [16, 364, "横"],
  [18, 266, "下"],
  [32, 304, "下"],
])("スマホで、文字の大きさ %ipx・知らせの幅 %ipx のとき", (textSize, width, place) => {
  it(`「元に戻す」を文言の${place}の右の端に置き、文言は残りの幅いっぱいに出す`, async () => {
    await emulateTouchScreen();
    await setBrowserTextSize(textSize);
    const { container } = await show({
      text: "「牛乳とパンと卵を買う」をゴミ箱に移動しました。",
    });
    container.style.width = `${width}px`;
    await animationsDone(document.body);
    const box = undoButton.element().parentElement!;
    const text = box.firstElementChild!.getBoundingClientRect();
    const button = undoButton.element().getBoundingClientRect();
    const right =
      box.getBoundingClientRect().right - 1 - parseFloat(getComputedStyle(box).paddingRight);
    expect(button.right).toBeCloseTo(right, 0);
    if (place === "横") {
      expect(button.left - text.right).toBeCloseTo(textSize, 0);
    } else {
      expect(text.right).toBeCloseTo(right, 0);
      expect(button.top - text.bottom).toBeCloseTo(textSize / 2, 0);
    }
  });
});

describe("「元に戻す」の高さ", () => {
  const height = async () => {
    await show();
    return undoButton.element().getBoundingClientRect().height;
  };

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    expect(await height()).toBe(touchSize());
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    expect(await height()).toBeLessThan(touchSize());
  });
});

it("選んでいる間・マウスを乗せている間は時間を止め、両方から離れたら数え直す", async () => {
  const { hold, release } = await show();
  undoButton.element().focus();
  expect(hold).toHaveBeenCalledOnce();
  await userEvent.hover(undoButton);
  focusStandIn();
  expect(release).not.toHaveBeenCalled();
  await userEvent.unhover(undoButton);
  expect(release).toHaveBeenCalledOnce();
});

describe("入力欄を選んでいる間も時間を止めるとき(holdWhileTyping)", () => {
  const showWhileTyping = async () => {
    const textarea = focusedOutsideInput("textarea");
    const [hold, release] = [vi.fn(), vi.fn()];
    await render(UndoNotice, { text: "", covered: false, hold, release, holdWhileTyping: true });
    return { textarea, hold, release };
  };

  it("スマホでは、出たときに入力欄を選んでいれば止め、離れたら数え直し、また選んだら止める", async () => {
    fakeTouchPointer();
    const { textarea, hold, release } = await showWhileTyping();
    expect(hold).toHaveBeenCalledOnce();
    focusStandIn();
    expect(release).toHaveBeenCalledOnce();
    textarea.focus();
    expect(hold).toHaveBeenCalledTimes(2);
  });

  it("PC では止めない(画面のキーボードが出ないため)", async () => {
    const { hold } = await showWhileTyping();
    expect(hold).not.toHaveBeenCalled();
  });
});

it("サイドバーの裏に隠れている間は、「元に戻す」に Tab で移れない", async () => {
  await show({ covered: true });
  await userEvent.tab();
  await expect.element(undoButton).not.toHaveFocus();
});
