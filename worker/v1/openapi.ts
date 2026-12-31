import { stringify } from "yaml";
import v1 from "./index";

// 外部用の API の仕様(OpenAPI 3.1)を、YAML の文字にする。リポジトリの openapi.yml は、これで作る
// (npm run openapi。作り直し忘れは openapi.test.ts で気付く)。パスは /api/v1 より後を書き、servers で頭を付ける。
// 題の名前は、設定(app.config.ts)から読まない。仕様は作った側の名前で出すもので、どのサーバでも同じ形のため
export function openApiYaml(): string {
  const document = v1.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: "Meep API",
      version: "v1",
      license: { name: "MIT", url: "https://opensource.org/licenses/MIT" },
      description:
        "The external API of Meep, for other tools to read and tidy up the memos written in the app. Paths are relative to your own Meep server (for example `https://meep.example.com/api/v1`). Send the API token with every request as `Authorization: Bearer <token>`. Until Meep 1.0, a release may change the API in a way that breaks your tool; its release notes say so.",
    },
    servers: [{ url: "/api/v1" }],
    security: [{ apiToken: [] }],
  });
  return stringify(document);
}
