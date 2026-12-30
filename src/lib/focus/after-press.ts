// 書いていた所から離れたときに、並びを動かす片付け(カードの下の列を閉じる・空のカードを消す・カテゴリを足す)を、押し終えるまで待たせる。
// 選択(フォーカス)は、押した瞬間(mousedown)に移る。そこで並びを動かすと、離す前に、押した物が指やカーソルの下からずれ、クリックが当たらないため。
// 指で触れたときは、離した後に mousedown・mouseup・click が続けて来るため、同じように待てる(スクロールしたときは、どれも来ない)

// 押している途中か
let pressing = false;
let waiting: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function end(): void {
  pressing = false;
  const runs = waiting;
  waiting = [];
  for (const run of runs) run();
}

const listen = (types: (keyof WindowEventMap)[], listener: (e: Event) => void) => {
  // 押した部品の処理より先に受ける(capture)。片付けは、押した部品がすることより先に済ませる
  // (押した瞬間に片付けていたときと同じ順。確かめの画面が開いた後では、名前を書き終えたことにならない)
  for (const type of types) window.addEventListener(type, listener, true);
};
listen(["mousedown"], () => {
  // 端末が忙しいと、前の押しの後の待ち(下)より先に、次の押しが来ることがある。次の押しの途中で終わらせない
  clearTimeout(timer);
  pressing = true;
});
// 離した所が違うと、クリックが来ないことがある。来るときは、mouseup のすぐ後に続けて来るため、その後まで待つ
listen(["mouseup"], () => (timer = setTimeout(end)));
// 離したことが知らされない終わり方(リンクを引きずり始めた・右クリックのメニューが開いた等)と、押したままのキー・閉じるタブでも、待たせたままにしない
listen(["click", "pointercancel", "dragstart", "contextmenu", "pagehide"], end);
// 押す前から押さえているキー(Ctrl を押しながらのクリック等)の繰り返しは、数えない
listen(["keydown"], (e) => {
  if (!(e as KeyboardEvent).repeat) end();
});

// 押している途中なら押し終えてから、そうでなければ(キー・コードで離れた)すぐに run を呼ぶ
export function afterPress(run: () => void): void {
  if (pressing) waiting.push(run);
  else run();
}
