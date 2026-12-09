// 描いた画像の点(ImageData)から WebP を作る。ブラウザの canvas には頼らず、いつもライブラリ(@jsquash/webp。libwebp を
// WebAssembly にしたもの)で作る。Safari(iPhone のブラウザはすべて)は canvas から WebP を作れず、頼むと何も言わずに PNG で返すため。
// ブラウザで作れるときもライブラリで作り、作り方を1つにする(どのブラウザでも同じ出来上がりになり、テストの Chromium で iPhone と同じ道を確かめられる)。
// ライブラリは、画像を縮めるときに初めて読み込む(最初に開くときに読む量に入れないため)。
// 読み込むのは作る部分(encode)だけにする。全体(@jsquash/webp)から読むと、使わない読む部分の WebAssembly も
// ビルドに出て、オフラインのためのキャッシュに入ってしまうため
export async function encodeWebp(image: ImageData, quality: number): Promise<Blob> {
  const { default: encode } = await import("@jsquash/webp/encode.js");
  return new Blob([await encode(image, { quality })], { type: "image/webp" });
}
