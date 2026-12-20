<script lang="ts">
  import { onDestroy } from "svelte";
  import { LoadedImage } from "../../images/loaded-image.svelte";
  import { observeNear } from "../../near";
  import Icon from "../../ui/Icon.svelte";

  // カードのサムネイル1枚。枠いっぱいに、はみ出た分を切って出す(枠は並べる側が作る)。読み終えるまでは何も出さない。
  // 読めなかったら(サーバにもない・通信の失敗等)、壊れた画像の印を出す(大きく見る画面の「読み込めませんでした」と同じく、理由は分けない)。
  // 読む前から出さないのは、ほかの端末で付けて、まだ届いていない画像も、しばらくは読めないため。
  // label が空(「+N」の後ろに薄く出す画像)なら、印も出さない(「+N」の文字に重ならないように)
  let { memoId, id, label }: { memoId: string; id: string; label: string } = $props();

  // 画像の ID(と付いているメモ)は、このサムネイルの間は変わらない(並べる側が ID ごとに作り分ける)
  // svelte-ignore state_referenced_locally
  const thumbnail = new LoadedImage(memoId, id, "thumb");
  onDestroy(() => thumbnail.dispose());

  // 画面に近づいたら(画面の上下の端から1画面分の所まで来たら)読む。離れてまた近づいたときも呼び、まだ出ていなければ読み直す。
  // 読み直しを頼まれたら(retries)、見張り直す。見張りは始めた時点で近ければすぐ呼ぶため、近くにあるときだけ読み直す
  const watch = (element: Element) => {
    void thumbnail.retries;
    return observeNear(element, "100% 0px", () => void thumbnail.load());
  };
</script>

<div class="size-full" {@attach watch}>
  {#if thumbnail.url}
    <img class="size-full object-cover" src={thumbnail.url} alt={label} />
  {:else if thumbnail.failed && label}
    <div
      class="grid size-full place-items-center text-base-content/70"
      role="img"
      aria-label="{label}を読み込めませんでした"
    >
      <Icon size="md">
        <path d="m2 2 20 20" />
        <path d="M10.41 10.41a2 2 0 1 1-2.83-2.83" />
        <path d="M13.5 13.5 6 21" />
        <path d="m18 12 3 3" />
        <path d="M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.41-.59" />
        <path d="M21 15V5a2 2 0 0 0-2-2H9" />
      </Icon>
    </div>
  {/if}
</div>
