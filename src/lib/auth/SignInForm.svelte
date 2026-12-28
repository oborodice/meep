<script lang="ts">
  import { APP_NAME } from "../app-name";
  import { session, type SignInResult } from "./session.svelte";
  import { OUTDATED_MESSAGE, RETRY_MESSAGE } from "../sync/outdated";
  import { resumeSync } from "../sync/sync";
  import UpdateButton from "../sync/UpdateButton.svelte";
  import BusyLabel from "../ui/BusyLabel.svelte";
  import ErrorLine from "../ui/ErrorLine.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";
  import { onMount } from "svelte";
  import { hasFinePointer } from "../focus/pointer";

  // interrupted: いつもの画面を使っている途中に、サーバがサインインを求めて(401)切り替わったか
  let { interrupted = false }: { interrupted?: boolean } = $props();

  type Failure = Exclude<SignInResult, { kind: "ok" }>;

  let passphrase = $state("");
  // 前に送ったときの失敗(なければ null)。送り直したら消す
  let failure = $state<Failure | null>(null);
  // 失敗の文の ID(入力欄の説明として結び付け、入力欄に戻ったときにも読まれるように)
  const errorId = $props.id();
  let submitting = $state(false);
  let input: HTMLInputElement;
  // 使っている途中に切り替わったと伝える文(interrupted のときだけ)
  let interruption: HTMLElement | undefined = $state();

  // 使っている途中に切り替わったら、そう伝える文を選ぶ(選んでいた所はいつもの画面ごと消え、選択がページの頭に落ちるため。
  // 選ぶと読み上げられる)。パスフレーズの欄は選ばない。気付かずにメモを打ち続けると、続きが欄に入り、改行のたびに
  // 送られて、サインインの失敗に数えられるため。欄には、文から Tab 1回で移れる。
  // 初めて開いたときは、マウスが主の端末でだけ欄を選ぶ(すぐ打ち始められるように。
  // スマホでは開いただけでキーボードが出て邪魔なため選ばない)
  onMount(() => {
    if (interrupted) interruption?.focus();
    else if (hasFinePointer()) input.focus();
  });

  // 失敗ごとの文。画面が古いときは、文の終わりに更新ボタンを続ける
  function message(failure: Failure): string {
    switch (failure.kind) {
      case "invalid":
        return "パスフレーズが違います。";
      case "locked":
        return `失敗が続いたため、しばらくサインインできません。${failure.minutes}分ほど待ってから、再度試してください。`;
      case "outdated":
        return OUTDATED_MESSAGE;
      case "failed":
        return `サインインできませんでした。${RETRY_MESSAGE}`;
    }
  }

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    if (submitting) return;
    submitting = true;
    failure = null;
    const result = await session.signIn(passphrase);
    submitting = false;
    if (result.kind === "ok") {
      passphrase = "";
      resumeSync();
    } else {
      failure = result;
    }
  }
</script>

<!-- 枠(カード)では囲まない。画面にはほかに何もなく、分ける相手がないため。このアプリでは、枠で囲んだものはメモ1枚の印でもある。
     指で触る端末(スマホ)では、欄とボタンを、指で押す高さにする(app.css の touch) -->
<form class="flex w-full flex-col gap-3" {onsubmit}>
  <!-- アイコンと名前を1つのまとまりにし、下の欄との間は、まとまりの中(12px)より広く空ける(24px) -->
  <div class="mb-3 flex flex-col gap-3">
    <!-- アプリのアイコン(ホーム画面・タブと同じ絵。白い角丸の四角ごと、どちらのテーマでも同じに出す)。
         ライトでは白い四角が背景に溶けるため、四角の角丸(512 のうち 96。64px では 12px)に合わせた線で縁取る。
         名前は見出しにあるので、飾りとして読み上げない -->
    <img class="mx-auto size-16 rounded-xl border border-line" src="/icon.svg" alt="" />
    <!-- アプリの名前は、上のアイコンに負けず、ひと目で分かる大きさ(24px)・太字にし、アイコンに合わせて真ん中にそろえる -->
    <h1 class="text-center text-2xl font-bold">{APP_NAME}</h1>
  </div>
  {#if interrupted}
    <!-- 上の onMount で選べるようにする(tabindex="-1"。Tab では止まらない)。
         1行に収まらない狭い画面では、語の途中ではなく、文の間で折る -->
    <p class="text-center text-sm" tabindex="-1" bind:this={interruption}>
      <span class="inline-block">サインインが切れました。</span><span class="inline-block">
        再度サインインしてください。
      </span>
    </p>
  {/if}
  <!-- 見えないユーザー名の欄。パスフレーズだけでサインインするが、パスワードの管理機能(ブラウザの保存・1Password 等)は
       ユーザー名で「どのアカウントのパスフレーズか」を覚えるため、ないと保存や自動入力がうまく働かないことがある
       (ブラウザもコンソールで置くよう案内する)。サーバには送らない -->
  <input type="text" name="username" autocomplete="username" value="meep" hidden />
  <input
    class="input w-full not-pointer-fine:h-touch"
    type="password"
    autocomplete="current-password"
    placeholder="パスフレーズ"
    aria-label="パスフレーズ"
    aria-invalid={failure?.kind === "invalid"}
    aria-describedby={failure ? errorId : undefined}
    required
    bind:value={passphrase}
    bind:this={input}
  />
  <!-- 誤りの印は、パスフレーズが違うときだけ(ほかの失敗は、入力の誤りではないため) -->
  <LiveRegion shown={failure !== null} urgent>
    {#if failure}
      <ErrorLine id={errorId}>
        {message(failure)}{#if failure.kind === "outdated"}<UpdateButton />{/if}
      </ErrorLine>
    {/if}
  </LiveRegion>
  <!-- 待っていることの読み上げ。Enter で送ると、選んでいるのは欄のままで、ボタンの aria-busy は読まれないため。
       見える人には、ボタンの回る印で伝わるため、見せない -->
  <LiveRegion shown={submitting} class="sr-only">サインインしています…</LiveRegion>
  <!-- 送っている間は押せなくし(disabled にはしない。app.css の、押せないボタンの決まり。Enter で送るのも onsubmit で止める)、
       待っていることを、ボタンを選んだときの読み上げ(aria-busy)と回る印(BusyLabel)で伝える -->
  <button
    class="btn btn-primary not-pointer-fine:h-touch"
    type="submit"
    aria-disabled={submitting}
    aria-busy={submitting}
  >
    <BusyLabel busy={submitting} size="sm">サインイン</BusyLabel>
  </button>
</form>
