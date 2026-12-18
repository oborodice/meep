import { expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { updateApp } from "./update";
import UpdateButton from "./UpdateButton.svelte";
import { quietPeriod } from "../../test/wait";

// 切り替える処理を置き換え、押したときに呼ぶか・結果をどう出すかを見る(切り替え方は update のテストで確かめている)
vi.mock("./update", () => ({ updateApp: vi.fn() }));

// 押す前は「更新する」、切り替えている間は「更新しています…」と名前が変わるため、どちらにも当たる形で指す
const button = page.getByRole("button", { name: /^更新/ });
const alert = page.getByRole("alert");

// 終わるまで待たせる切り替え。返した finish で、切り替えられたかを決めて終わらせる
function pendingUpdate() {
  let finish!: (ok: boolean) => void;
  vi.mocked(updateApp).mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  // mockImplementation は次のテストに残るため、戻す
  onTestFinished(() => {
    vi.mocked(updateApp).mockReset();
  });
  return (ok: boolean) => finish(ok);
}

it("押したら新しい版に切り替え、切り替えている間は押せず、その間だと伝える", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await expect.element(button).toHaveAccessibleName("更新する");
  await button.click();
  expect(updateApp).toHaveBeenCalledOnce();
  await expect.element(button).toBeDisabled();
  await expect.element(button).toHaveAccessibleName("更新しています…");
});

it("切り替えている間も、選択はボタンに残し、押しても重ねて切り替えない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  await quietPeriod();
  await expect.element(button).toHaveFocus();
  await button.click({ force: true });
  expect(updateApp).toHaveBeenCalledOnce();
});

it("ボタンの要素を、使う側に渡す(画面が古くなったときに、ボタンを選ぶため)", async () => {
  let element: HTMLButtonElement | undefined;
  // 受け取り方(bind)を本物と同じにするため、渡す値を作り直さずにそのまま渡す
  await render(UpdateButton, {
    get element() {
      return element;
    },
    set element(value) {
      element = value;
    },
  });
  expect(element).toBe(button.element());
});

it("文の一部に見えるよう、背景のない下線付きの文字にし、色は周りに合わせ、途中で折り返さない", async () => {
  const { container } = await render(UpdateButton);
  container.style.color = "rgb(200, 0, 0)";
  const style = getComputedStyle(button.element());
  expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(style.textDecorationLine).toBe("underline");
  expect(style.color).toBe("rgb(200, 0, 0)");
  expect(style.whiteSpace).toBe("nowrap");
});

it("切り替えている間は、下線を消し、指の形のカーソルにしない(押せないと見て分かるように)", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  await userEvent.hover(button, { force: true });
  const style = getComputedStyle(button.element());
  expect(style.textDecorationLine).toBe("none");
  expect(style.cursor).toBe("default");
});

it("切り替えられたら、読み込み直すまで押せないままにする", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(true);
  // 押したときの処理が、結果を受け取り終えるのを待つ(待たないと、受け取る前の押せない状態を見てしまう)。受け取った後も押せないままか
  await quietPeriod();
  await expect.element(button).toBeDisabled();
  await expect.element(alert).not.toBeInTheDocument();
});

it("切り替えられなければ、通信の状態を確かめるよう伝え、もう一度押せるようにする", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(false);
  await expect
    .element(alert)
    .toHaveTextContent("更新できませんでした。通信の状態を確認し、再度試してください。");
  await expect.element(button).toBeEnabled();
  await expect.element(button).toHaveAccessibleName("更新する");
});

it("もう一度押したら、前の失敗の知らせを消す", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(false);
  await expect.element(alert).toBeInTheDocument();
  await button.click();
  await expect.element(alert).not.toBeInTheDocument();
});
