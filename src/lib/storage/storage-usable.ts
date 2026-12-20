// この端末に保存できるか(localStorage と IndexedDB)。ブラウザの設定でサイトのデータを止めていると、
// localStorage は触っただけで投げる。IndexedDB は、あっても開くときに断られる(Chrome・Brave で確かめた)ため、
// 見つけるのは localStorage の方。IndexedDB は開いて確かめると待つことになり、最初の画面が遅れるため、
// あるかだけを見る(ないブラウザでは、端末の保存を読み込んだだけで落ちるため)
const PROBE_KEY = "storage-probe";

export function storageUsable(): boolean {
  try {
    localStorage.setItem(PROBE_KEY, "1");
    localStorage.removeItem(PROBE_KEY);
  } catch {
    return false;
  }
  return typeof indexedDB === "object" && indexedDB !== null;
}
