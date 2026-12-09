<script module lang="ts">
  // カードに並べる枠の数。画像がこれより多ければ、最後の枠に残りの枚数(+N)を出す
  export const THUMBNAIL_SLOTS = 4;
</script>

<script lang="ts">
  import type { MemoImage } from "#shared/image";
  import ImageRemoveButton from "../../images/ImageRemoveButton.svelte";
  import CardThumbnail from "./CardThumbnail.svelte";

  // カードに付いている画像を、正方形の枠で横に並べる(縦長の画像でも、カードが高くならないように)。
  // 枠に収まらない分は、最後の枠に「+N」で数を出す。
  // onremove を渡すと(カードを選んでいる間)、全部の画像を並べ(どれでも外せるように)、1枚ずつ「×」で外せる
  let { images, onremove }: { images: readonly MemoImage[]; onremove?: (id: string) => void } =
    $props();

  const overflow = $derived(!onremove && images.length > THUMBNAIL_SLOTS);
  const shown = $derived(overflow ? images.slice(0, THUMBNAIL_SLOTS - 1) : images);
  const rest = $derived(images.length - shown.length);

  // 枠の見た目(正方形・角を丸める・読み終えるまでの地の色)。サムネイルと「+N」で揃える
  const frame = "aspect-square overflow-hidden rounded-box bg-base-200";
</script>

{#if images.length > 0}
  <!-- 列の数は、枠の数に合わせる -->
  <ul
    class="grid gap-2"
    style:grid-template-columns="repeat({THUMBNAIL_SLOTS}, minmax(0, 1fr))"
    aria-label="付いている画像"
  >
    {#each shown as image, i (image.id)}
      <li class="relative">
        <div class={frame}><CardThumbnail id={image.id} label="画像{i + 1}" /></div>
        {#if onremove}
          <ImageRemoveButton n={i + 1} onclick={() => onremove(image.id)} />
        {/if}
      </li>
    {/each}
    {#if overflow}
      <li class={[frame, "grid place-items-center text-lg"]} aria-label="ほかに{rest}枚">
        +{rest}
      </li>
    {/if}
  </ul>
{/if}
