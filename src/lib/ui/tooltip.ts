import { isImeKey } from "../ime";
import type { Attachment } from "svelte/attachments";

// アイコンだけのボタンに付ける、名前の吹き出し。マウスを乗せたときと、キーボードで選んだとき(:focus-visible)に、ボタンの下に出す。
// ブラウザの title では、キーボードで選んだときに出ず、読み上げによっては名前と title を2回読むため、これに替える。
// - 読み上げには出さない(aria-hidden。名前は aria-label で伝わっている)
// - 指で押したときは出さない(指には乗せるだけの操作がなく、押せばすぐボタンが動くため)
// - Esc で消せる(選んでいる所は動かさない)。押したときも消す(title と同じ)。マウスも選択も離れたら、次はまた出す
// - 止まったままのマウスの下に、ボタンの方が来たとき(名前の入力欄が閉じて戻った・スクロールした・上のカードが消えた等)は、
//   マウスを動かすまで出さない(乗せたのではないのに出て、下の隣の行等を隠さないように)
// - マウスで吹き出しの上へ移っても消さない(ボタンの中に置き、乗せたままとみなす。ボタンとの間もすき間なく覆う)。
//   キーボードで選んで出しただけのときは、マウスの押しを下へ通す(下の隣の行のボタン等を、隠して押せなくしないように)
// - ページの一番上(top layer)に出し、外側の枠で切れないようにする。画面の端では、はみ出さない所へずらす。
//   場所はボタンから測って決める(CSS のアンカーは、ボタンに付けた別のアンカー(設定のメニュー)とぶつかるため)
// ボタンの上でマウスが動いてから出すまで(ブラウザの title と同じくらい。上の列等をマウスで横切るたびに出ないように)
const HOVER_DELAY_MS = 500;
// 画面の端から空ける幅(px)
const EDGE_PX = 8;

// 吹き出しを作る(まだページには置かない)
function createTip(name: string | null): HTMLElement {
  const tip = document.createElement("span");
  tip.popover = "manual";
  tip.setAttribute("aria-hidden", "true");
  // 外側は透明で、上下に 4px 広げる(ボタンとの間を覆い、マウスで吹き出しへ移るときに途切れないように)
  tip.className =
    "inset-auto m-0 cursor-default overflow-visible border-0 bg-transparent px-0 py-1";
  const label = tip.appendChild(document.createElement("span"));
  // 枠・背景・角の丸み・影は、リンクの吹き出し(OpenLinkBubble.svelte)とそろえる。文字の色・太さは、ボタン(大きく見る画面は白)から受け継がない
  label.className =
    "block w-max rounded-box border border-line bg-base-200 px-2 py-0.5 text-sm font-normal text-base-content shadow-sm";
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

// マウスの最後の場所と、今来た pointermove で動いたか。WebKit(Safari)は、スクロールで物がマウスの下に来たときも、
// 止まったままの場所で pointermove を送るため、場所で見分ける
// (最初の吹き出しのボタンが出てから、まだマウスが動いていない間は、最後の場所が分からず、WebKit では出ることがある)
// (movementX・movementY では見分けない。マウスが窓の外から戻ったとき、Chromium では動いていても 0 になるため)
let lastAt: { x: number; y: number } | undefined;
let pointerMoved = false;
function notePointer({ pointerType, clientX: x, clientY: y }: PointerEvent) {
  // 指では出さない。止まったままのマウスも、動いたことにしない(両方ある端末)
  if (pointerType === "touch") {
    pointerMoved = false;
    return;
  }
  pointerMoved = x !== lastAt?.x || y !== lastAt.y;
  lastAt = { x, y };
}
// マウスがページの外へ出たら忘れる(同じ場所に戻ってきても、動いたことにする)。指は、離すたびに出たことになるため、除く
function forgetPointer({ pointerType }: PointerEvent) {
  if (pointerType !== "touch") lastAt = undefined;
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
    function onpointermove() {
      if (!hovered || moved || !pointerMoved) return;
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
    // どちらも、全てのボタンで1つ(同じ関数は、何度付けても1つのまま)。ボタンの onpointermove より先に動くよう、capture にする
    addEventListener("pointermove", notePointer, { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", forgetPointer);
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
