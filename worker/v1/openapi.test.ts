import { expect, it } from "vitest";
import { parse } from "yaml";
import v1 from "./index";
import { openApiYaml } from "./openapi";

// リポジトリの openapi.yml が、今の API から作ったものと同じか。API を変えて作り直し忘れると落ちる。
// 作り直すときは npm run openapi(このテストを、ファイルを書き換える指定で流す)
it("openapi.yml は、今の外部用の API から作ったものと同じ", async () => {
  await expect(openApiYaml()).toMatchFileSnapshot("../../openapi.yml");
});

// createRoute を使わずに書いた操作(app.get 等)は、仕様に黙って載らないため
it("外部用の API のどの操作も、仕様に載っている", () => {
  const { paths } = parse(openApiYaml()) as { paths: Record<string, object> };
  const documented = Object.entries(paths).flatMap(([path, operations]) =>
    Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`),
  );
  // 初めの1つは、専用トークンの確かめ(index.ts の app.use)で、操作ではない。
  // 形で除くと、全てのパスを受ける操作(app.all("*"))も同じ形のため、見落とす
  const [tokenCheck, ...operations] = v1.routes;
  expect(tokenCheck).toMatchObject({ method: "ALL", path: "/*" });
  // 同じ操作が、値の確かめと処理の分で、何度も並ぶ
  const served = new Set(
    operations.map(({ method, path }) => `${method} ${path.replace(/:(\w+)/g, "{$1}")}`),
  );
  expect([...served].toSorted()).toEqual(documented.toSorted());
});
