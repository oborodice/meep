// 描いた画像の点(ImageData)から WebP を作る。ブラウザの canvas には頼らず、いつもライブラリ(@jsquash/webp。libwebp を
// WebAssembly にしたもの)で作る。Safari(iPhone のブラウザはすべて)は canvas から WebP を作れず、頼むと何も言わずに PNG で返すため。
// ブラウザで作れるときもライブラリで作り、作り方を1つにする(どのブラウザでも同じ出来上がりになり、テストの Chromium で iPhone と同じ道を確かめられる)。
// ライブラリは、画像を縮めるときに初めて読み込む(最初に開くときに読む量に入れないため)。
// 読み込むのは作る部分(encode)だけにする。全体(@jsquash/webp)から読むと、使わない読む部分の WebAssembly も
// ビルドに出て、オフラインのためのキャッシュに入ってしまうため

let ready: Promise<unknown> | undefined;

// 作る部分の続き(WebAssembly 等)まで読む。読めなかったら忘れ、次に使うときにまた読む。
// encode に任せないのは、読めなかったことを覚えたままにし、通信が戻っても、ページを読み込み直すまで失敗し続けるため
function load(init: () => Promise<unknown>): Promise<unknown> {
  ready ??= init().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

export async function encodeWebp(image: ImageData, quality: number): Promise<Blob> {
  const { default: encode, init } = await import("@jsquash/webp/encode.js");
  await load(init);
  return new Blob([await encode(image, { quality })], { type: "image/webp" });
}
