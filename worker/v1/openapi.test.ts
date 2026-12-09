import { expect, it } from "vitest";
import { openApiYaml } from "./openapi";

// リポジトリの openapi.yml が、今の API から作ったものと同じか。API を変えて作り直し忘れると落ちる。
// 作り直すときは npm run openapi(このテストを、ファイルを書き換える指定で流す)
it("openapi.yml は、今の外部用の API から作ったものと同じ", async () => {
  await expect(openApiYaml()).toMatchFileSnapshot("../../openapi.yml");
});
