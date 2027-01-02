import { isImeKey } from "../ime";
import type { Attachment } from "svelte/attachments";

// アイコンだけのボタンに付ける、名前の吹き出し。マウスを乗せたときと、キーボードで選んだとき(:focus-visible)に、ボタンの下に出す。
// ブラウザの title では、キーボードで選んだときに出ず、読み上げによっては名前と title を2回読むため、これに替える。
// - 読み上げには出さない(aria-hidden。名前は aria-label で伝わっている)
// - 指で押したときは出さない(指には乗せるだけの操作がなく、押せばすぐボタンが動くため)
// - Esc で消せる(選んでいる所は動かさない)。押したときも消す(title と同じ)。マウスも選択も離れたら、次はまた出す
// - 止まったままのマウスの下に、ボタンの方が来たとき(名前の入力欄が閉じて戻った・スクロールした・上のカードが消えた等)は、
//   マウスを動かすまで出さない(乗せたのではないのに出て、下の隣の行等を隠さないように)。
//   Safari では、スクロールで来たときは出る(止まったままのマウスにも、pointermove が届くため)
// - マウスで吹き出しの上へ移っても消さない(ボタンの中に置き、乗せたままとみなす。ボタンとの間もすき間なく覆う)。
//   キーボードで選んで出しただけのときは、マウスの押しを下へ通す(下の隣の行のボタン等を、隠して押せなくしないように)
// - ページの一番上(top layer)に出し、外側の枠で切れないようにする。画面の端では、はみ出さない所へずらす。
//   場所はボタンから測って決める(CSS のアンカーは、ボタンに付けた別のアンカー(設定のメニュー)とぶつかるため)
// ボタンの上でマウスが動いてから出すまで(ブラウザの title と同じくらい。上の列等をマウスで横切るたびに出ないように)
const HOVER_DELAY_MS = 500;
// 画面の端から空ける幅(px)
const EDGE_PX = 8;

// 小さい吹き出しの枠・背景・角の丸み・影。「リンクを開く」(OpenLinkBubble.svelte)と、長すぎるカテゴリの名前の知らせ(CategoryNameInput.svelte)も、同じ見た目にする
export const BUBBLE_FRAME = "rounded-box border border-line bg-base-200 shadow-sm";

// 吹き出しを作る(まだページには置かない)
function createTip(name: string | null): HTMLElement {
  const tip = document.createElement("span");
  tip.popover = "manual";
  tip.setAttribute("aria-hidden", "true");
  // 外側は透明で、上下に 4px 広げる(ボタンとの間を覆い、マウスで吹き出しへ移るときに途切れないように)
  tip.className =
    "inset-auto m-0 cursor-default overflow-visible border-0 bg-transparent px-0 py-1";
  const label = tip.appendChild(document.createElement("span"));
  // 文字の色・太さは、ボタン(大きく見る画面は白)から受け継がない
  label.className = `${BUBBLE_FRAME} block w-max px-2 py-0.5 text-sm font-normal text-base-content`;
  label.style.maxWidth = `calc(100vw - ${2 * EDGE_PX}px)`;
  label.textContent = name;
  // 吹き出しを押しても、ボタンを押したことにしない(ボタンの中に置いているため)
  tip.addEventListener("mousedown", (e) => e.preventDefault());
  tip.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  return tip;
}

// ボタンの下の真ん中に出す。下に入らなければ上に出し、左右は画面の中に収める
function placeTip(tip: HTMLElement, owner: HTMLElement) {
  const box = owner.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  const viewWidth = document.documentElement.clientWidth;
  const below =
    box.bottom + height <= document.documentElement.clientHeight - EDGE_PX ||
    box.top - height < EDGE_PX;
  const center = box.left + box.width / 2 - width / 2;
  tip.style.left = `${Math.max(EDGE_PX, Math.min(center, viewWidth - width - EDGE_PX))}px`;
  tip.style.top = `${below ? box.bottom : box.top - height}px`;
}

// text: 出す名前。渡さなければ、ボタンの読み上げの名前(aria-label)をそのまま出す(出すときに読み、名前が変わっても合わせる)
export function tooltip(text?: string): Attachment<HTMLElement> {
  return (owner) => {
    let tip: HTMLElement | null = null;
    let whileShown: AbortController | undefined;
    // マウスが乗っているか(hovered)・乗ってから動いたか(moved)・動いてから少したったか(hoverShown)
    let hovered = false;
    let moved = false;
    let hoverShown = false;
    let focused = false;
    let dismissed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let focusTimer: ReturnType<typeof setTimeout> | undefined;

    function update() {
      if (!hovered && !focused) dismissed = false;
      if ((hoverShown || focused) && !dismissed) show();
      else hide();
      tip?.classList.toggle("pointer-events-none", !hoverShown);
    }

    function show() {
      if (tip) return;
      const shown = createTip(text ?? owner.getAttribute("aria-label"));
      tip = shown;
      owner.append(shown);
      shown.showPopover();
      const follow = () => placeTip(shown, owner);
      follow();
      whileShown = new AbortController();
      const { signal } = whileShown;
      document.addEventListener("keydown", onkeydown, { signal });
      addEventListener("scroll", follow, { capture: true, passive: true, signal });
      addEventListener("resize", follow, { signal });
    }

    function hide() {
      if (!tip) return;
      tip.remove();
      tip = null;
      whileShown?.abort();
    }

    // 変換中の Esc は、変換をやめるためのもののため使わない。ほか(引き出したサイドバーを閉じる等)は止め、
    // 吹き出しを消すだけにする(選んでいる所を動かさずに消せるように。もう1回押せば、そちらが動く)。
    // 画面に重ねて出す画面(大きく見る画面)の Esc は止めない(閉じるのに2回押すことになるため。閉じれば吹き出しも消える)
    function onkeydown(e: KeyboardEvent) {
      if (e.key !== "Escape" || isImeKey(e) || e.defaultPrevented) return;
      if (!owner.closest("dialog:modal")) e.preventDefault();
      dismissed = true;
      update();
    }

    function onpointerenter() {
      hovered = true;
    }

    // 動かして乗せたときは、乗った知らせ(pointerenter)のすぐ後に来る。乗った知らせがまだなら出さない
    // (押すと名前が変わるボタンでは、乗せたまま付け直されるため。押して消した吹き出しが、また出ないように)
    // 指では出さない(止まったままのマウスが乗っているボタンを、指でなぞったときも)
    function onpointermove({ pointerType }: PointerEvent) {
      if (!hovered || moved || pointerType === "touch") return;
      moved = true;
      timer = setTimeout(() => {
        hoverShown = true;
        update();
      }, HOVER_DELAY_MS);
    }

    function onpointerleave() {
      clearTimeout(timer);
      hovered = false;
      moved = false;
      hoverShown = false;
      update();
    }

    // 出すのは、選び終えてからにする(メニューを Esc で閉じて選択が歯車に戻ったとき等、ほかのポップオーバーを
    // 出し入れしている途中では出せず、ブラウザが止めるため)
    function onfocus() {
      focused = owner.matches(":focus-visible");
      clearTimeout(focusTimer);
      focusTimer = setTimeout(update);
    }

    function onblur() {
      focused = false;
      update();
    }

    function onclick() {
      dismissed = true;
      update();
    }

    const controller = new AbortController();
    const { signal } = controller;
    owner.addEventListener("pointerenter", onpointerenter, { signal });
    owner.addEventListener("pointermove", onpointermove, { signal });
    owner.addEventListener("pointerleave", onpointerleave, { signal });
    owner.addEventListener("focus", onfocus, { signal });
    owner.addEventListener("blur", onblur, { signal });
    owner.addEventListener("click", onclick, { signal });
    return () => {
      clearTimeout(timer);
      clearTimeout(focusTimer);
      hide();
      controller.abort();
    };
  };
}
