// どこからも使われていないもの、使われ方が1通りしかないものを並べる: クラスとオブジェクトのメンバー、省ける引数と props
import { basename } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  commonJsNote,
  lineAt,
  readCode,
  type CodeFile,
} from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { type ImportedPath, importedPathIn } from "../../audit/scripts/code/import-paths.ts";
import { printList } from "../../audit/scripts/print-list.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import {
  child,
  children,
  flag,
  isFunction,
  literal,
  nameOf,
  readable,
  text,
  treeOf,
  visit,
  type Node,
  type Tree,
  type Visit,
} from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node <skills>/audit-refactoring/scripts/unused.ts
Prints members of classes, objects and components that no other file uses, and parameters (those of
constructors included) and props that no call gives, or that every call gives the same value.
Of parameters and props with a single call, only those that it leaves out are listed, and with no call, none.
Members are matched by name. Uses in tests don't count, but are named.`;

// 名前と、それを決めている節
interface Declared {
  name: string;
  node: Node;
}

// ほかのファイルから持ってきた名前。name が "*" なら、ファイルの全部
interface Imported {
  path: string;
  name: string;
}

interface Module extends CodeFile, Tree {
  visits: Visit[];
  // このファイルでの名前 → 持ってきた元
  imports: Map<string, Imported>;
  exports: Declared[];
  // 名前だけで使われたもの(メンバー・分割代入のキー)
  members: Set<string>;
  // 名前 → その名前の節と、その名前のメンバーを指す節(a.f なら f)。関数ごとに全部の節を見ると、このリポジトリで2分かかる
  named: Map<string | undefined, Visit[]>;
}

function importsOf(path: string, visits: Visit[], importedPath: ImportedPath) {
  const imports = new Map<string, Imported>();
  for (const { node } of visits) {
    if (!["ImportDeclaration", "ImportExpression"].includes(node.type)) continue;
    const quoted = literal(child(node, "source"));
    const target = quoted && importedPath(path, quoted.slice(1, -1));
    if (!target) continue;
    // import(…) は、どの名前を使うかを追わない
    if (node.type === "ImportExpression")
      imports.set(`import ${target}`, { path: target, name: "?" });
    for (const specifier of children(node, "specifiers")) {
      const local = nameOf(child(specifier, "local")) ?? "";
      const name = nameOf(child(specifier, "imported")) ?? local;
      const special = { ImportNamespaceSpecifier: "*", ImportDefaultSpecifier: "default" };
      const known = Object.entries(special).find(([type]) => type === specifier.type)?.[1];
      imports.set(local, { path: target, name: known ?? name });
    }
  }
  return imports;
}

function exportsOf(visits: Visit[]): Declared[] {
  return visits
    .filter(({ node }) => node.type === "ExportNamedDeclaration")
    .flatMap(({ node }) => {
      const declaration = child(node, "declaration");
      const declarators = children(declaration, "declarations");
      const declared = declarators.length > 0 ? declarators : declaration ? [declaration] : [];
      return declared.flatMap((found) => {
        const name = nameOf(child(found, "id"));
        return name ? [{ name, node: found }] : [];
      });
    });
}

function membersOf(visits: Visit[]): Set<string> {
  return new Set(
    visits.flatMap(({ node, parents }) => {
      if (node.type === "MemberExpression") return nameOf(child(node, "property")) ?? [];
      const isKey = node.type === "Property" && parents.at(-1)?.type === "ObjectPattern";
      return isKey ? (nameOf(child(node, "key")) ?? []) : [];
    }),
  );
}

function readModule(file: CodeFile, importedPath: ImportedPath): Module {
  const tree = treeOf(file);
  const visits = tree.roots.flatMap((root) => [...visit(root)]);
  return {
    ...file,
    ...tree,
    visits,
    imports: importsOf(file.path, visits, importedPath),
    exports: exportsOf(visits),
    members: membersOf(visits),
    named: Map.groupBy(visits, ({ node }) =>
      nameOf(node.type === "MemberExpression" ? child(node, "property") : node),
    ),
  };
}

const placeOf = ({ path, source }: CodeFile, node: Node) => `${path}:${lineAt(source, node.start)}`;

const usersText = (users: string[]) => `used by ${users.join(" and ") || "nothing"}`;

// 部品の <script> が export するもの(bind:this で受け取って呼ぶ)か
const isOfInstance = ({ instance }: Module, { start }: Node) =>
  instance !== undefined && instance.start <= start && start < instance.end;

// クラスなら、そのコンストラクタ
function constructorOf(node: Node): Node | undefined {
  const members = node.type === "ClassDeclaration" ? children(child(node, "body"), "body") : [];
  const found = members.find((member) => text(member, "kind") === "constructor");
  return child(found, "value");
}

// クラスの外に見せているメンバー、export したオブジェクトのメソッド、部品の <script> の export
function publicMembers(module: Module): (Declared & { owner: string })[] {
  return module.exports.flatMap(({ name: owner, node }) => {
    if (isOfInstance(module, node))
      return { owner: basename(module.path, ".svelte"), name: owner, node };
    const init = child(node, "init");
    const inside =
      node.type === "ClassDeclaration"
        ? children(child(node, "body"), "body").filter(
            (m) => text(m, "accessibility") !== "private",
          )
        : init?.type === "ObjectExpression"
          ? children(init, "properties").filter((m) => {
              const value = child(m, "value");
              return value !== undefined && isFunction(value);
            })
          : [];
    return inside.flatMap((member) => {
      const name = nameOf(child(member, "key"));
      return name && name !== "constructor" ? [{ owner, name, node: member }] : [];
    });
  });
}

function unusedMembers(module: Module, code: Module[], tests: Module[]): string[] {
  const usedIn = (users: Module[], name: string) =>
    users.some((user) => user !== module && user.members.has(name));
  return publicMembers(module)
    .filter(({ name }) => !usedIn(code, name))
    .map(({ owner, name, node }) => {
      const users = [
        ...(module.members.has(name) ? ["its own file"] : []),
        ...(usedIn(tests, name) ? ["tests"] : []),
      ];
      return `${placeOf(module, node)} ${owner}.${name}: ${usersText(users)}`;
    });
}

// 呼び出し・部品を置いた所の1つで、何を渡したか。文字・数・真偽の値はその書き方、ほかの式は "…"。渡していなければ undefined
type Given = (key: string) => string | undefined;

interface Option {
  key: string;
  label: string;
  node: Node;
  optional: boolean;
}

// どの呼び出しも渡さない、省けるもの。または、どの呼び出しも同じ値を渡すもの
function fixedOptions(
  module: Module,
  options: Option[],
  calls: Given[],
  testCalls: Given[],
): string[] {
  if (calls.length === 0) return [];
  return options.flatMap(({ key, label, node, optional }) => {
    const given = calls.map((call) => call(key));
    const [first] = given;
    const count = `${calls.length} ${calls.length === 1 ? "place" : "places"}`;
    if (optional && given.every((value) => value === undefined)) {
      const inTests = testCalls.some((call) => call(key) !== undefined) ? ", only in tests" : "";
      return `${placeOf(module, node)} ${label}: given in none of ${count}${inTests}`;
    }
    if (calls.length > 1 && first && first !== "…" && given.every((value) => value === first))
      return `${placeOf(module, node)} ${label}: ${first} in all ${count}`;
    return [];
  });
}

// 一番外側で名前を付けた関数と、クラスのコンストラクタ(クラスの名前で)と、export したオブジェクトのメソッド。
// owner は、そのオブジェクトの名前
function namedFunctions(module: Module): (Declared & { owner?: string })[] {
  const top = module.visits.flatMap(({ node, parents }): Declared[] => {
    const outside = parents.every(({ type }) =>
      ["Program", "ExportNamedDeclaration", "VariableDeclaration"].includes(type),
    );
    const name = nameOf(child(node, "id"));
    const made =
      node.type === "VariableDeclarator" ? child(node, "init") : (constructorOf(node) ?? node);
    return outside && name && made ? [{ name, node: made }] : [];
  });
  const methods = publicMembers(module)
    .filter(({ node }) => node.type === "Property")
    .flatMap(({ owner, name, node }) => {
      const value = child(node, "value");
      return value ? [{ owner, name, node: value }] : [];
    });
  // 関数でなければ引数もない
  return [...top, ...methods].filter(({ node }) => isFunction(node));
}

// module を import(…) で読むか。そのときは、何を使うかが分からない
const importsLazily = (user: Module, module: Module) =>
  [...user.imports.values()].some(({ path, name }) => path === module.path && name === "?");

// 名前を決める節 parent が、node を値として受け取るか: 変数やプロパティの中身と、クラスが継ぐもの
const isValue = (parent: Node, node: Node) =>
  ["init", "value", "superClass"].some((key) => child(parent, key) === node);

// user の中で、module の関数を呼ぶ(クラスを new する)所。そのほかに、値として渡していたら undefined
function callsIn(user: Module, module: Module, name: string, owner?: string): Node[] | undefined {
  const top = owner ?? name;
  const isTop = (local: string | undefined) => {
    if (!local) return false;
    const from = user.imports.get(local);
    return user === module ? local === top : from?.path === module.path && from.name === top;
  };
  const isNamespace = (node: Node | undefined) => {
    const from = user.imports.get(nameOf(node) ?? "");
    return !owner && from?.path === module.path && from.name === "*";
  };
  const isTarget = (node: Node | undefined): boolean => {
    if (node?.type !== "MemberExpression") return !owner && isTop(nameOf(node));
    const object = child(node, "object");
    const isOwner = owner ? isTop(nameOf(object)) : isNamespace(object);
    return isOwner && nameOf(child(node, "property")) === name;
  };
  // 呼ばず、値としても渡さない所: 名前を決める所と、クラスを型や instanceof に使う所
  const naming = [
    "ImportSpecifier",
    "FunctionDeclaration",
    "ClassDeclaration",
    "VariableDeclarator",
    "Property",
    "TSTypeReference",
    "BinaryExpression",
  ];
  if (importsLazily(user, module)) return undefined;
  const names = new Set([name, ...[...user.imports.keys()].filter(isTop)]);
  const calls: Node[] = [];
  for (const { node, parents } of [...names].flatMap((each) => user.named.get(each) ?? [])) {
    if (!isTarget(node)) continue;
    const parent = parents.at(-1);
    if (parent && child(parent, "callee") === node) calls.push(parent);
    else if (!parent || !naming.includes(parent.type) || isValue(parent, node)) return undefined;
  }
  return calls;
}

const argumentsOf = (calls: Node[]): Given[] =>
  calls.map((call) => (key) => {
    const value = children(call, "arguments")[Number(key)];
    return value && (literal(value) ?? "…");
  });

function fixedParameters(module: Module, code: Module[], tests: Module[]): string[] {
  return namedFunctions(module).flatMap(({ name, owner, node }) => {
    const find = (users: Module[]) => users.map((user) => callsIn(user, module, name, owner));
    const found = find(code);
    const calls = found.flatMap((list) => list ?? []);
    const spread = calls.some((call) =>
      children(call, "arguments").some(({ type }) => type === "SpreadElement"),
    );
    if (spread || found.includes(undefined)) return [];
    // constructor(private a) の a は、もう1つ内側にある
    const params = children(node, "params").map((param) => child(param, "parameter") ?? param);
    const options = params.map((param, i) => ({
      key: String(i),
      label: `${owner ? `${owner}.` : ""}${name}(${nameOf(param) ?? "…"})`,
      node: param,
      optional: param.type === "AssignmentPattern" || flag(param, "optional"),
    }));
    const testCalls = find(tests).flatMap((list) => list ?? []);
    return fixedOptions(module, options, argumentsOf(calls), argumentsOf(testCalls));
  });
}

function propsOf({ instance }: Module): Option[] {
  const pattern = children(instance, "body")
    .flatMap((statement) => children(statement, "declarations"))
    .filter((declared) => nameOf(child(child(declared, "init"), "callee")) === "$props")
    .map((declared) => child(declared, "id"))[0];
  const type = child(child(pattern, "typeAnnotation"), "typeAnnotation");
  const omittable = children(type, "members")
    .filter((member) => flag(member, "optional"))
    .map((member) => nameOf(child(member, "key")));
  return children(pattern, "properties").flatMap((node) => {
    const key = nameOf(child(node, "key"));
    const optional = child(node, "value")?.type === "AssignmentPattern" || omittable.includes(key);
    return key ? [{ key, label: key, node, optional }] : [];
  });
}

function attributeValue(attribute: Node): string {
  if (flag(attribute, "value")) return "true";
  const [only, ...others] = children(attribute, "value");
  if (only?.type === "Text" && others.length === 0) return JSON.stringify(text(only, "data"));
  return literal(child(child(attribute, "value"), "expression")) ?? "…";
}

// 部品を置いた所で渡したもの。{...props} があれば、何を渡したか分からないため undefined
function givenTo(component: Node): Map<string, string> | undefined {
  const attributes = children(component, "attributes");
  if (attributes.some(({ type }) => type === "SpreadAttribute")) return undefined;
  const given = new Map(attributes.map((a) => [text(a, "name") ?? "", attributeValue(a)]));
  for (const inside of children(child(component, "fragment"), "nodes")) {
    if (inside.type === "Comment" || (inside.type === "Text" && !text(inside, "data")?.trim()))
      continue;
    // {#snippet name()} は name として、ほかの中身は children として渡る
    const name = inside.type === "SnippetBlock" ? nameOf(child(inside, "expression")) : undefined;
    given.set(name ?? "children", "…");
  }
  return given;
}

function fixedProps(module: Module, code: Module[]): string[] {
  const places = code.flatMap((user) =>
    user.visits
      .filter(({ node }) => node.type === "Component")
      .filter(({ node }) => user.imports.get(text(node, "name") ?? "")?.path === module.path)
      .map(({ node }) => givenTo(node)),
  );
  if (places.includes(undefined) || code.some((user) => importsLazily(user, module))) return [];
  const calls = places.map(
    (given): Given =>
      (key) =>
        given?.get(key),
  );
  return fixedOptions(module, propsOf(module), calls, []);
}

function findUnused(files: CodeFile[], readFile: typeof readSource): Record<string, string[]> {
  const importedPath = importedPathIn(new Set(files.map(({ path }) => path)), readFile);
  const modules = files.map((file) => readModule(file, importedPath));
  const code = modules.filter(({ path }) => !isTest(path));
  const tests = modules.filter(({ path }) => isTest(path));
  return {
    Members: code.flatMap((module) => unusedMembers(module, code, tests)),
    Parameters: code.flatMap((module) => fixedParameters(module, code, tests)),
    Props: code.flatMap((module) => fixedProps(module, code)),
  };
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    needParser();
    const files = readable(readCode(shell, readFile));
    for (const [title, lines] of Object.entries(findUnused(files, readFile)))
      printList(title, lines);
    for (const note of commonJsNote(files)) console.log(note);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
