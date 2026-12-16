<script lang="ts">
  import { APP_NAME } from "#shared/app";
  import { session } from "./session.svelte";
  import { OUTDATED_MESSAGE } from "../sync/outdated";
  import { resumeSync } from "../sync/sync";
  import UpdateButton from "../sync/UpdateButton.svelte";

  let passphrase = $state("");
  let error = $state("");
  // 画面が古く、ログインを受け付けてもらえなかったか(更新ボタンを出す)
  let outdated = $state(false);
  let submitting = $state(false);

  async function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    submitting = true;
    error = "";
    outdated = false;
    const result = await session.login(passphrase);
    submitting = false;
    if (result.kind === "ok") {
      passphrase = "";
      resumeSync();
    } else if (result.kind === "invalid") {
      error = "合言葉が違います。";
    } else if (result.kind === "locked") {
      error = `失敗が続いたため、しばらくログインできません。${result.minutes}分ほど待ってから、再度試してください。`;
    } else if (result.kind === "outdated") {
      error = OUTDATED_MESSAGE;
      outdated = true;
    } else {
      error = "ログインできませんでした。通信の状態を確認し、再度試してください。";
    }
  }
</script>

<!-- 枠の線は、メモのカードと同じ濃さ(文字の色の20%。暗いテーマでも背景に溶けないように) -->
<form class="card border border-base-content/20 bg-base-100" {onsubmit}>
  <div class="card-body gap-3">
    <h1 class="card-title">{APP_NAME}</h1>
    <!-- 見えないユーザー名の欄。合言葉だけでログインするが、パスワードの管理機能(ブラウザの保存・1Password 等)は
         ユーザー名で「どのアカウントの合言葉か」を覚えるため、ないと保存や自動入力がうまく働かないことがある
         (ブラウザもコンソールで置くよう案内する)。サーバーには送らない -->
    <input type="text" name="username" autocomplete="username" value="meep" hidden />
    <input
      class="input w-full"
      type="password"
      autocomplete="current-password"
      placeholder="合言葉"
      aria-label="合言葉"
      required
      bind:value={passphrase}
    />
    <!-- 画面が古いときは、文言の終わりに続けて更新ボタンを置く -->
    {#if error}
      <p class="text-sm text-error" role="alert">
        {error}{#if outdated}<UpdateButton />{/if}
      </p>
    {/if}
    <button class="btn btn-primary" type="submit" disabled={submitting}>ログイン</button>
  </div>
</form>
