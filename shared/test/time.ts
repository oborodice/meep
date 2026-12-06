// 端末の結合テストで、今の時刻を決める補助
import { vi } from "vitest";

// 今の時刻(Date.now)を time にする。タイマーは本物のまま(偽の時計 useFakeClock は、タイマーまで偽にする)。
// テストの後は、Vitest が自動で戻す(restoreMocks)
export function at(time: number): void {
  vi.spyOn(Date, "now").mockReturnValue(time);
}
