import { inProject } from "../../../working-rules/scripts/project.ts";

// 型・lint・書式を確かめるコマンドが、どれもあるプロジェクトのファイル
export const NPM_PROJECT: Record<string, string> = {
  [inProject("package.json")]: JSON.stringify({
    scripts: { check: "tsc", lint: "oxlint", "format:check": "oxfmt" },
  }),
};
export const readNpmProject = (path: string): string => NPM_PROJECT[path]!;
