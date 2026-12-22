<script lang="ts">
  import { APP_NAME } from "../app-name";
</script>

<!-- 端末に保存できないとき(storage-usable.ts)に、画面の代わりに出す。サインイン画面(App.svelte・SignInForm.svelte)と同じ並びにする。
     ボタンは置かない。許可はブラウザの設定でするもので、ここからはできないため -->
<main class="flex min-h-dvh items-center justify-center p-4">
  <div class="flex w-full max-w-sm flex-col gap-3">
    <div class="mb-3 flex flex-col gap-3">
      <img class="mx-auto size-16 rounded-xl border border-line" src="/icon.svg" alt="" />
      <h1 class="text-center text-2xl font-bold">{APP_NAME}</h1>
    </div>
    <p>
      このブラウザの設定では使えません。このサイトのデータの保存を許可してから、再読み込みしてください。
    </p>
  </div>
</main>
