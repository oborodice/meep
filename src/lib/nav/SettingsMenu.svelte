<script lang="ts">
  import type { Snippet } from "svelte";

  // 上の列の右に置く、設定のメニュー(歯車)。押すと下に開き、中に children(テーマ・サインアウト等)を出す。
  // ブラウザのポップオーバー(popover)で開け閉めし、外を押す・Esc で閉じる
  let { children }: { children: Snippet } = $props();

  const id = $props.id();
  // 開くメニューを、歯車のボタンの下に付ける(CSS のアンカー)。名前はこの部品ごとに分ける
  const anchor = `--settings-${id}`;
  // メニューを開いているか(開いている間は、歯車に薄い背景を付けたままにする)
  let open = $state(false);
</script>

<!-- 開いている間は、マウスを乗せたときと同じ薄い背景を付けたままにする(どのボタンで開いたメニューかが分かるように) -->
<button
  type="button"
  class={[
    "btn btn-ghost btn-square btn-sm",
    open && "[--btn-bg:color-mix(in_oklab,currentColor_10%,transparent)]",
  ]}
  aria-label="設定"
  title="設定"
  popovertarget={id}
  style:anchor-name={anchor}
>
  <svg
    class="size-5"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"
    />
    <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
  </svg>
</button>

<!-- 右の端に置くため、ボタンの右端にそろえて左へ広げる(dropdown-end)。ページと見分けられるよう、枠の線を引く。
     中身の間は、中の囲みの flex の gap で空ける(space-y は、後ろに画面に出ない要素(サインアウトの確かめの dialog)が続くと、
     見えている最後の行の下にも余白を付け、下の余白が広く見えたため。gap は、画面に固定して出す dialog には付かない)。
     メニューそのものを flex にしないのは、閉じた popover を隠す display を上書きし、閉じている間も出てしまうため -->
<div
  {id}
  popover
  class="dropdown dropdown-end w-max rounded-box border border-line bg-base-100 p-3 shadow-lg"
  style:position-anchor={anchor}
  ontoggle={(e) => (open = e.newState === "open")}
>
  <div class="flex flex-col gap-2">
    {@render children()}
  </div>
</div>
