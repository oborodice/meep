// スキルの2つの側: どのプロジェクトにも入れるもの(.agents/skills/)と、決まった技術のもの(.agents/stacks/)
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

export const AGENTS = join(import.meta.dirname, "..");
export const readIn = (path: string): string => readFileSync(join(AGENTS, path), "utf8");

// folder(.agents/ からの道のり)の下のファイル。道のりは、どれも .agents/ から
export const filesIn = (folder: string): string[] =>
  readdirSync(join(AGENTS, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) =>
      join(parentPath, name)
        .slice(AGENTS.length + 1)
        .split(sep)
        .join("/"),
    );

export const skillsIn = (folder: "skills" | "stacks"): string[] =>
  readdirSync(join(AGENTS, folder), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name);

// 決まった技術のもので、まだ .agents/stacks/ に移していないスクリプトと、その文。移したら消す。足してはいけない
export const UNMOVED: readonly RegExp[] = [
  // コードを読むもの
  /^skills\/audit\/scripts\/code\//,
  /^skills\/audit\/scripts\/(?:print-list|stack-settings)\.(?:test\.)?ts$/,
  /^skills\/audit-architecture\/scripts\/(?:dependencies|lint-gaps|literals)\.(?:test\.)?ts$/,
  /^skills\/audit-(?:refactoring|tests)\/scripts\//,
  /^skills\/audit-security\/scripts\/build-contents\.(?:test\.)?ts$/,
  /^skills\/audit-usability\/scripts\/texts\.(?:test\.)?ts$/,
  /^skills\/review-pr\/scripts\/large-code\.(?:test\.)?ts$/,
  // 動いているアプリと Cloudflare を見るもの
  /^skills\/audit\/running-the-app\.md$/,
  /^skills\/audit\/scripts\/app\//,
  /^skills\/audit\/scripts\/(?:contrast-ratio|is-clear|is-inert|name-of|top-at)\.(?:browser\.test\.)?ts$/,
  /^skills\/audit\/scripts\/(?:limits|usage)\.(?:test\.)?ts$/,
  /^skills\/audit\/scripts\/test\/small-page\.ts$/,
  /^skills\/audit-(?:accessibility|performance|usability)\/scripts\//,
  /^skills\/audit-bugs\/scripts\/inspect\.(?:browser\.test\.)?ts$/,
];
export const isUnmoved = (path: string): boolean => UNMOVED.some((place) => place.test(path));
