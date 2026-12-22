// 選んでいた所が消えた・隠れた・止まった(inert・disabled)ために、選択がページの頭(body)に落ちたら、テストを失敗にする。
// 落ちると、キーボード・読み上げで使う人は、どこにいるか分からなくなり、たどり直しになるため。
// 落ちたかは、描くたびに見る(隠れた・止まったときは、blur が来ないため)
let last: Element | null = null;
let lost: string[] = [];
let allowed = false;
let frame = 0;

function canStillFocus(element: Element): boolean {
  return (
    element.isConnected &&
    element.closest("[inert]") === null &&
    !(element as HTMLButtonElement).disabled &&
    // 調べられないブラウザ(Safari 17.4 より前のふりをするテスト)では、見えているとみなす
    (!element.checkVisibility || element.checkVisibility())
  );
}

function label(element: Element): string {
  const name = element.getAttribute("aria-label") ?? element.textContent.trim().slice(0, 30);
  return `<${element.tagName.toLowerCase()}> ${name}`;
}

function check(): void {
  const now = document.activeElement;
  const fellToBody = now === null || now === document.body;
  if (fellToBody && last && !canStillFocus(last)) {
    lost.push(label(last));
  }
  last = now;
}

// 選べない所を押して離れたときは、落ちたと数えない(押した人が選んだ所のため)。
// focusout で見分けないのは、消すときにも、まだ置いてあるうちに focusout が来るため
const FOCUSABLE =
  "a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]";
function onPointerDown(event: PointerEvent): void {
  if (event.target instanceof Element && event.target.closest(FOCUSABLE) === null) last = null;
}

function watch(): void {
  check();
  frame = requestAnimationFrame(watch);
}

export function startFocusGuard(): void {
  last = document.activeElement;
  lost = [];
  allowed = false;
  document.addEventListener("pointerdown", onPointerDown, true);
  watch();
}

export async function stopFocusGuard(): Promise<void> {
  await new Promise(requestAnimationFrame);
  check();
  cancelAnimationFrame(frame);
  document.removeEventListener("pointerdown", onPointerDown, true);
  if (lost.length > 0 && !allowed) {
    throw new Error(`Focus fell to body from: ${lost.join(" / ")}`);
  }
}

// このテストでは、落ちてもよいとする(わざと落とす場面を確かめるテスト用)
// (次のテストの始めに、startFocusGuard が戻す)
export function allowFocusLoss(): void {
  allowed = true;
}
