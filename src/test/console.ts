// 失敗を確かめるテストで、コンソールに出るエラーを黙らせる(出たかを確かめるときは、返す spy を使う)
import { vi } from "vitest";

export function silenceErrors() {
  return vi.spyOn(console, "error").mockImplementation(() => {});
}
