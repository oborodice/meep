import { stringify } from "yaml";
import v1 from "./index";

// 外部用の API の仕様(OpenAPI 3.1)を、YAML の文字にする。リポジトリの openapi.yml は、これで作る
// (npm run openapi。作り直し忘れは openapi.test.ts で気付く)。パスは /api/v1 より後を書き、servers で頭を付ける
export function openApiYaml(): string {
  const document = v1.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: "jeep API",
      version: "1",
      description:
        "The external API of jeep, for other tools to read and tidy up the memos written in the app. Send the API token with every request.",
    },
    servers: [{ url: "/api/v1" }],
    security: [{ apiToken: [] }],
  });
  return stringify(document);
}
