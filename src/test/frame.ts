// ブラウザのテストで、次の描画まで待つ(描き直しを2回分。出した直後の大きさの知らせ・見張りの知らせ等を、済ませてから次へ進むため)
export function nextFrame(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}
