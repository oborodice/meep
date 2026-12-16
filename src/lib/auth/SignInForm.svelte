<script lang="ts">
  import { APP_NAME } from "#shared/app";
  import { session } from "./session.svelte";
  import { OUTDATED_MESSAGE } from "../sync/outdated";
  import { resumeSync } from "../sync/sync";
  import UpdateButton from "../sync/UpdateButton.svelte";

  let passphrase = $state("");
  let error = $state("");
  // 画面が古く、サインインを受け付けてもらえなかったか(更新ボタンを出す)
  let outdated = $state(false);
  let submitting = $state(false);

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    submitting = true;
    error = "";
    outdated = false;
    const result = await session.signIn(passphrase);
    submitting = false;
    if (result.kind === "ok") {
      passphrase = "";
      resumeSync();
    } else if (result.kind === "invalid") {
      error = "パスフレーズが違います。";
    } else if (result.kind === "locked") {
      error = `失敗が続いたため、しばらくサインインできません。${result.minutes}分ほど待ってから、再度試してください。`;
    } else if (result.kind === "outdated") {
      error = OUTDATED_MESSAGE;
      outdated = true;
    } else {
      error = "サインインできませんでした。通信の状態を確認し、再度試してください。";
    }
  }
</script>

<!-- 枠(カード)では囲まない。画面にはほかに何もなく、分ける相手がないため。このアプリでは、枠で囲んだものはメモ1枚の印でもある -->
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
  <!-- 見えないユーザー名の欄。パスフレーズだけでサインインするが、パスワードの管理機能(ブラウザの保存・1Password 等)は
       ユーザー名で「どのアカウントのパスフレーズか」を覚えるため、ないと保存や自動入力がうまく働かないことがある
       (ブラウザもコンソールで置くよう案内する)。サーバーには送らない -->
  <input type="text" name="username" autocomplete="username" value="meep" hidden />
  <input
    class="input w-full"
    type="password"
    autocomplete="current-password"
    placeholder="パスフレーズ"
    aria-label="パスフレーズ"
    required
    bind:value={passphrase}
  />
  <!-- 画面が古いときは、文言の終わりに続けて更新ボタンを置く -->
  {#if error}
    <p class="text-sm text-error" role="alert">
      {error}{#if outdated}<UpdateButton />{/if}
    </p>
  {/if}
  <button class="btn btn-primary" type="submit" disabled={submitting}>サインイン</button>
</form>
