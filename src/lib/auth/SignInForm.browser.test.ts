import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { resumeSync } from "../sync/sync";
import SignInForm from "./SignInForm.svelte";
import { quietPeriod } from "../../test/wait";
import { spinner } from "../../test/placement";
import { leadingWarning } from "../../test/warning";
import { isVisuallyHidden } from "../../test/visually-hidden";
import { type SignInResult, session } from "./session.svelte";
import { hasFinePointer } from "../focus/pointer";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// サインインと同期の再開の行き先。サーバとのやり取りは、session と sync のテストで確かめている
vi.mock("./session.svelte", () => ({
  session: { signIn: vi.fn() } satisfies Partial<typeof session>,
}));
vi.mock("../sync/sync", () => ({ resumeSync: vi.fn() }));
// マウスが主の端末(PC)か。初めて開いたときに欄を選ぶかが変わる(見分け方は pointer のテストで確かめている)
vi.mock("../focus/pointer", () => ({ hasFinePointer: vi.fn(() => true) }));

const passphrase = page.getByLabelText("パスフレーズ");
const signInButton = page.getByRole("button", { name: "サインイン" });
const alert = page.getByRole("alert");
const status = page.getByRole("status");
const heading = page.getByRole("heading", { level: 1 });
// 使っている途中に切り替わったと伝える文
const interruption = page.getByText("サインインが切れました。再度サインインしてください。");
// 入れるパスフレーズ
const TYPED = "パスフレーズです";

// パスフレーズを入れてサインインする。サーバの返事は result
async function signIn(result: SignInResult) {
  vi.mocked(session.signIn).mockResolvedValue(result);
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
}

beforeEach(() => {
  vi.mocked(hasFinePointer).mockReturnValue(true);
});

// サインインの返事を止めておく。返す関数を返す
function holdSignIn(): (result: SignInResult) => void {
  const { promise, resolve } = Promise.withResolvers<SignInResult>();
  vi.mocked(session.signIn).mockReturnValue(promise);
  return resolve;
}

it("見出しに、アプリの名前(設定の名前。テストでは Test App)を出す", async () => {
  await render(SignInForm);
  await expect.element(heading).toHaveTextContent("Test App");
});

it("見出しは24pxの太字で、真ん中にそろえる", async () => {
  await render(SignInForm);
  const style = getComputedStyle(heading.element());
  expect(style.fontSize).toBe("24px");
  expect(style.fontWeight).toBe("700");
  expect(style.textAlign).toBe("center");
});

describe("開いたときに選ぶ所", () => {
  describe("使っている途中に切り替わって出たら(interrupted)", () => {
    it.each([
      ["マウスが主の端末", true],
      ["指で触る端末(スマホ)", false],
    ])("%sでも、欄ではなく、そう伝える文を選ぶ", async (_, finePointer) => {
      vi.mocked(hasFinePointer).mockReturnValue(finePointer);
      await render(SignInForm, { interrupted: true });
      await expect.element(interruption).toHaveFocus();
    });

    // 幅は、端末のフォームの幅(画面の幅から左右の余白を引いたもの)。360px の画面では、1行に収まらない
    it("1行に収まらない狭い画面では、文の間で折る", async () => {
      const { container } = await render(SignInForm, { interrupted: true });
      container.style.width = "328px";
      const [first, second] = [...interruption.element().children].map((sentence) =>
        sentence.getBoundingClientRect(),
      );
      expect(second.top).toBeGreaterThanOrEqual(first.bottom);
      const lineHeight = parseFloat(getComputedStyle(interruption.element()).lineHeight);
      expect([first.height, second.height]).toEqual([lineHeight, lineHeight]);
    });

    it("気付かずに打ち続けても、欄に入らず、送らない。Tab 1回で欄に移れる", async () => {
      await render(SignInForm, { interrupted: true });
      await expect.element(interruption).toHaveFocus();
      await userEvent.keyboard("a b{Enter}c{Enter}");
      await expect.element(passphrase).toHaveValue("");
      // 欄が空でも送ろうとすると、ブラウザが欄を選ぶ
      await expect.element(interruption).toHaveFocus();
      expect(session.signIn).not.toHaveBeenCalled();
      await userEvent.tab();
      await expect.element(passphrase).toHaveFocus();
    });
  });

  it("初めて開いたときは、切り替わったと伝える文を出さない", async () => {
    await render(SignInForm);
    await expect.element(passphrase).toBeVisible();
    await expect.element(interruption).not.toBeInTheDocument();
  });

  it("初めて開いたとき、マウスが主の端末では、すぐ打てるようパスフレーズの欄を選ぶ", async () => {
    await render(SignInForm);
    await expect.element(passphrase).toHaveFocus();
  });

  it("初めて開いたとき、指で触る端末(スマホ)では、パスフレーズの欄を選ばない(キーボードが出て邪魔なため)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    await render(SignInForm);
    await expect.element(passphrase).toBeInTheDocument();
    await expect.element(passphrase).not.toHaveFocus();
  });
});

describe("アイコン", () => {
  it("ホーム画面・タブと同じ絵を、64pxで真ん中に出し、飾りとして読み上げない", async () => {
    await render(SignInForm);
    const icon = heading.element().parentElement!.querySelector("img")!;
    expect(icon.getAttribute("src")).toBe("/icon.svg");
    expect(icon.alt).toBe("");
    const box = icon.getBoundingClientRect();
    const form = passphrase.element().closest("form")!.getBoundingClientRect();
    expect([box.width, box.height]).toEqual([64, 64]);
    expect(box.left - form.left).toBeCloseTo(form.right - box.right, 0);
  });

  it("絵を読み込める(置き場所の名前を変えたり、消したりしても気づけるように)", async () => {
    await render(SignInForm);
    const icon = heading.element().parentElement!.querySelector("img")!;
    await icon.decode();
    expect(icon.naturalWidth).toBeGreaterThan(0);
  });

  it("白い四角が背景に溶けないよう、四角の角丸(12px)に合わせて縁取る", async () => {
    await render(SignInForm);
    const style = getComputedStyle(heading.element().parentElement!.querySelector("img")!);
    expect(style.borderTopWidth).toBe("1px");
    expect(style.borderTopLeftRadius).toBe("12px");
  });
});

it("アイコンと名前を1つのまとまりにし、名前と下の欄の間(24px)は、アイコンと名前の間(12px)より広い", async () => {
  await render(SignInForm);
  const icon = heading.element().parentElement!.querySelector("img")!.getBoundingClientRect();
  const name = heading.element().getBoundingClientRect();
  const input = passphrase.element().getBoundingClientRect();
  expect(name.top - icon.bottom).toBe(12);
  expect(input.top - name.bottom).toBe(24);
});

it("欄とボタンは、フォームの幅いっぱい(置く側が決めた幅)に広げる", async () => {
  await render(SignInForm);
  const form = passphrase.element().closest("form")!;
  expect(passphrase.element().getBoundingClientRect().width).toBe(
    form.getBoundingClientRect().width,
  );
  expect(signInButton.element().getBoundingClientRect().width).toBe(
    form.getBoundingClientRect().width,
  );
});

describe("欄とボタンの高さ", () => {
  const heights = async () => {
    await render(SignInForm);
    return [passphrase, signInButton].map((l) => l.element().getBoundingClientRect().height);
  };

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    expect(await heights()).toEqual([touchSize(), touchSize()]);
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    for (const height of await heights()) expect(height).toBeLessThan(touchSize());
  });
});

describe("サインインの結果", () => {
  it("通ったら、パスフレーズの欄を空にし、同期を再開する", async () => {
    await render(SignInForm);
    await signIn({ kind: "ok" });
    expect(session.signIn).toHaveBeenCalledExactlyOnceWith(TYPED);
    await expect.element(passphrase).toHaveValue("");
    expect(resumeSync).toHaveBeenCalledOnce();
    await expect.element(alert).toBeEmptyDOMElement();
  });

  it.each<[string, SignInResult, string]>([
    ["パスフレーズが違う", { kind: "invalid" }, "パスフレーズが違います。"],
    [
      "失敗が続いた(あと何分待つかを出す)",
      { kind: "locked", minutes: 7 },
      "失敗が続いたため、しばらくサインインできません。7分ほど待ってから、再度試してください。",
    ],
    // 文言の終わりに、更新ボタン(「更新する」)が続く
    ["画面が古い", { kind: "outdated" }, "新しいバージョンがあります。更新する"],
    [
      "通信できない等",
      { kind: "failed" },
      "サインインできませんでした。通信の状態を確認し、再度試してください。",
    ],
  ])(
    "%sときは、文の前に注意の印を付けてそう伝え、打ち直せるようパスフレーズを残す",
    async (_, result, message) => {
      await render(SignInForm);
      await signIn(result);
      await expect.element(alert).toHaveTextContent(message);
      expect(leadingWarning(alert.element().firstElementChild!)).not.toBeNull();
      await expect.element(passphrase).toHaveValue(TYPED);
      expect(resumeSync).not.toHaveBeenCalled();
    },
  );
});

describe("失敗の文と、パスフレーズの欄の結び付け", () => {
  it.each<[string, SignInResult, string]>([
    ["パスフレーズが違う", { kind: "invalid" }, "true"],
    ["失敗が続いた", { kind: "locked", minutes: 15 }, "false"],
    ["画面が古い", { kind: "outdated" }, "false"],
    ["通信できない等", { kind: "failed" }, "false"],
  ])(
    "%sときは、文を欄の説明にする。誤りの印は、パスフレーズが違うときだけ(ほかは入力の誤りではない)",
    async (_, result, invalid) => {
      await render(SignInForm);
      await signIn(result);
      await expect.element(alert).not.toBeEmptyDOMElement();
      // 説明の文そのものではなく、どの要素を指すかで見る(画面が古いときの文は、中に「更新する」のボタンがあり、
      // テストの道具が説明を空と計算するため。ブラウザの読み上げで読まれるかは、確かめていない)
      const message = alert.element().firstElementChild!;
      expect(message.id).not.toBe("");
      await expect.element(passphrase).toHaveAttribute("aria-describedby", message.id);
      await expect.element(passphrase).toHaveAttribute("aria-invalid", invalid);
    },
  );

  it("送り直したら、説明も誤りの印も外す", async () => {
    await render(SignInForm);
    await signIn({ kind: "invalid" });
    await expect.element(passphrase).toHaveAttribute("aria-invalid", "true");
    holdSignIn();
    await userEvent.click(signInButton);
    await expect.element(passphrase).toHaveAttribute("aria-invalid", "false");
    await expect.element(passphrase).not.toHaveAttribute("aria-describedby");
  });
});

describe("更新ボタン", () => {
  // 文言の終わりに続けて置く
  const updateButton = alert.getByRole("button", { name: "更新する" });

  it("画面が古いときは、出す", async () => {
    await render(SignInForm);
    await signIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
  });

  it("ほかの失敗では、出さない", async () => {
    await render(SignInForm);
    await signIn({ kind: "failed" });
    await expect.element(alert).not.toBeEmptyDOMElement();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("送り直したら、消す", async () => {
    await render(SignInForm);
    await signIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
    holdSignIn();
    await userEvent.click(signInButton);
    await expect.element(updateButton).not.toBeInTheDocument();
  });
});

it("パスフレーズが空のまま押しても、送らない(送るとサーバは形の誤りとして断り、「通信の状態を確認し」と、的外れな文言になるため)", async () => {
  await render(SignInForm);
  await userEvent.click(signInButton);
  expect(session.signIn).not.toHaveBeenCalled();
});

it("送り直したら、前の結果の文言を消す", async () => {
  await render(SignInForm);
  await signIn({ kind: "invalid" });
  await expect.element(alert).not.toBeEmptyDOMElement();
  // 返事は返さない。返事の前に消えていることを確かめるため(返事の後なら、新しい結果の文言に変わるだけでも消える)
  holdSignIn();
  await userEvent.click(signInButton);
  await expect.element(alert).toBeEmptyDOMElement();
});

it("失敗の文の読み上げの囲みは、失敗する前から置き、中身だけを出す(囲みごと出すと、読まれないことがあるため)", async () => {
  await render(SignInForm);
  await expect.element(alert).toBeEmptyDOMElement();
  const region = alert.element();
  await signIn({ kind: "invalid" });
  await expect.element(alert).toHaveTextContent("パスフレーズが違います。");
  expect(alert.element()).toBe(region);
});

it("送っている間も、選択はボタンに残し、押しても・Enter でも重ねて送らない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  await render(SignInForm);
  holdSignIn();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
  await expect.element(signInButton).toBeDisabled();
  await quietPeriod();
  await expect.element(signInButton).toHaveFocus();
  await userEvent.click(signInButton, { force: true });
  await userEvent.type(passphrase, "{Enter}");
  expect(session.signIn).toHaveBeenCalledOnce();
});

it("Enter で送っている間は、欄を選んだままでも、サインインしていると読み上げに伝え(文字は見せない)、返事が来たら消す。囲みは前から置く", async () => {
  await render(SignInForm);
  const answer = holdSignIn();
  const region = status.element();
  await expect.element(status).toBeEmptyDOMElement();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.type(passphrase, "{Enter}");
  await expect.element(status).toHaveTextContent("サインインしています…");
  await expect.element(passphrase).toHaveFocus();
  expect(status.element()).toBe(region);
  expect(isVisuallyHidden(region)).toBe(true);
  answer({ kind: "invalid" });
  await expect.element(status).toBeEmptyDOMElement();
});

it("送っている間は、ボタンを押せず、読み上げには待っていると伝える。返事が来たら、また押せる", async () => {
  await render(SignInForm);
  const answer = holdSignIn();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
  await expect.element(signInButton).toBeDisabled();
  await expect.element(signInButton).toHaveAttribute("aria-busy", "true");
  answer({ kind: "invalid" });
  await expect.element(signInButton).toBeEnabled();
  await expect.element(signInButton).toHaveAttribute("aria-busy", "false");
});

it("送っている間は、回る印を出し(BusyLabel)、返事が来たら消す", async () => {
  await render(SignInForm);
  const answer = holdSignIn();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
  await expect.element(signInButton).toHaveAttribute("aria-busy", "true");
  expect(spinner(signInButton.element())).not.toBeNull();
  await expect.element(signInButton).toHaveAccessibleName("サインイン");
  answer({ kind: "invalid" });
  await expect.element(signInButton).toHaveAttribute("aria-busy", "false");
  expect(spinner(signInButton.element())).toBeNull();
});
