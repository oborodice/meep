// 基準(.agents/criteria/)の見出しごとに、どこを変えるときに、その下の項目を読むか。変更を書く人も、レビューする人も、これで選ぶ。
// 監査だけが見る項目には、理由を書く。どの項目も、どちらかに入れる: 書く人が知らないままになる決まりを、黙って作らないため(groups.test.ts が確かめる)
import { JAPANESE } from "../../audit/scripts/japanese.ts";

export interface Trigger {
  // 変わったファイル。テストと test/ の下は、inTests のときだけ当たる
  paths: string[];
  // テストと test/ の下だけに当たる
  inTests?: boolean;
  // あれば、変わった行(コメントの行は除く)のどれかに合うときだけ
  lines?: RegExp;
  // あれば、見出しの下の、この番号の項目だけ。なければ全部
  items?: string[];
}

// 変更を書くときも、レビューでも読まない項目
export interface AuditOnly {
  // 変更からは分からないわけか、書く人もレビューする人も従う、同じことを求める一覧や決まり
  auditOnly: string;
  // Trigger と同じ
  items?: string[];
}

export type Use = Trigger | AuditOnly;

const TESTS_LIST =
  "docs/TESTING.md の Any test と、docs/REVIEWING.md の一覧 Tests が、どのテストにも求める";
const CODE_LIST =
  "docs/REVIEWING.md の一覧 Code が、どの変更にも求める(書く人は docs/CODE.md から読む)";
const TEXT_LIST =
  "docs/REVIEWING.md の一覧 Docs and wording(Where text goes も)が、変えた文のどれにも求める";
const PLACES = "docs/ARCHITECTURE.md の Where code goes が、どのファイルにも求める";
const LOOK = "docs/UI.md の Look が、どの変更にも同じことを求める";
const BRANCHES =
  "docs/REVIEWING.md の一覧 Tests が、変えた分岐のどれにもテストを求める。項目は、全部は壊せない監査が選んで壊す所";
const IMPORTS =
  "どのファイルが何を読み込むかを、全体で並べないと分からない(監査の dependencies.ts)";
const RECORDS = "CI の過去の記録か、全部のテストを何度も動かした結果でしか分からない";
const LARGE_MEEP =
  "大きなデータを作り、ほかに何も動かさずに何度も測らないと決まらない(監査のスクリプトが測る)";
const ACCOUNT =
  "Cloudflare の今の上限と、大きな Meep が1日に使う量を比べないと決まらない。守る枠は docs/ARCHITECTURE.md の Platform にある";

const COMPONENTS = "src/**/*.svelte";
const MODULES = "src/**/*.ts";
const STATES = "src/**/*.svelte.ts";
const STORES = [
  "src/lib/memos/{memos,draft,drafts}.svelte.ts",
  "src/lib/memos/undo-offer/**/*.ts",
  "src/lib/categories/categories.svelte.ts",
];
// 文字を打つ部品
const TYPED_IN = [
  "src/lib/memos/MemoForm.svelte",
  "src/lib/memos/card/{CardBody,MemoCard}.svelte",
  "src/lib/categories/{AddCategory,CategoryNameInput}.svelte",
];
const SCRIPTS = ["scripts/**/*.ts", ".agents/skills/*/scripts/**/*.ts"];
const TESTS = ["{src,sw,shared,worker,vite,scripts,.agents,tests}/**/*.test.ts"];
const TEST_HELPERS = ["{src,shared,worker,scripts,.agents}/**/test/**/*"];
// スキルの、手順の文書
const SKILL_PAGES = [".agents/skills/*/*.md"];
// 決まりを書いてある文書
const RULES = ["AGENTS.md", "docs/*.md", ".agents/criteria/**/*.md", ...SKILL_PAGES];
// 端末の保存。入口(shared/db.ts)は、名前を並べるだけのため入れない
const DEVICE_DATA = "shared/db/**/*.ts";
const WORKER = "worker/**/*.ts";
const SERVER_ROUTES = ["worker/index.ts", "worker/app/**/*.ts", "worker/v1/**/*.ts"];
const CODE = [
  COMPONENTS,
  MODULES,
  "sw/**/*.ts",
  "shared/**/*.ts",
  WORKER,
  "vite/**/*.ts",
  ...SCRIPTS,
];
const DAILY_JOBS = ["worker/trash.ts", "worker/image-cleanup.ts"];

// 手で打つか、写して動かすもの。文書の中の、例のスクリプトの行も
const COMMANDS = /```|`(?:npm|npx|node|git|gh) |^\$ |^(?:import|const|await|console)\b/;
// 動きの変更。見た目(クラス)だけの変更で、動きの項目を呼び出さないため
const BEHAVIOR =
  /=>|\bfunction\b|\$(?:state|derived|effect|props)|\bon[a-z]+[=}]|\{[#@]|\bbind:|\b(?:await|return|if)\b/;
// package.json の、版の書かれた行
const VERSION = /"[\^~]?\d+\.\d+/;
const KEYS = /key(?:down|up)|beforeinput|oninput|onblur|isImeKey|composi/i;
// 押したときの処理と、フォームを送ったときの処理。{onclick} と縮めた書き方も
const PRESSED = /\bon(?:click|submit)\b/;
// 指で押すもの。押したときの処理がないもの(フォームを送るボタンやリンクなど)も、処理だけで押せるようにしたものも
const CONTROL = /<button|<a\b|<IconButton|<select|\bbtn\b|aria-disabled|\bonclick\b/;
// 後から出る文。<p> のほか、同じ行で値を入れた <span> と <div> も。
// 値だけが次の行にあるものと、{#if} で出す、値のない文は、見落とす
const LATE_TEXT = /<p\b|<(?:span|div)[^>]*>.*\{[a-z]/;
// 文字を打つ欄。type は別の行にあることが多いため、チェックボックスとファイルの欄も入る
const TEXT_FIELD = /<(?:input|textarea)\b/;
const FOCUS = /focus|outline|tabindex|inert|keydown|disabled|<dialog|popover/i;

export const GROUPS: Record<string, Record<string, Use[]>> = {
  accessibility: {
    "With the keyboard alone": [
      { paths: ["src/lib/focus/**/*.ts", "src/lib/nav/back-layer.ts"] },
      { paths: [COMPONENTS, STATES], lines: FOCUS },
      // 押すと自分ごと消えるボタンや、消える一覧は、フォーカスの行き先を考えていないと、FOCUS の語を1つも持たない
      { paths: [COMPONENTS], lines: PRESSED, items: ["M1"] },
      { paths: [COMPONENTS], lines: /\{#(?:if|each|key)|\{:else/, items: ["M1"] },
    ],
    "What a screen reader is given": [
      {
        paths: [COMPONENTS, "index.html"],
        lines:
          /aria-|role=|sr-only|alt=|<(?:button|a|img|input|textarea|select|h\d|ul|ol|li|label|nav|main|time|Icon\w*)\b/,
      },
    ],
    "What is announced": [
      {
        paths: [COMPONENTS, STATES],
        lines: /LiveRegion|announce|ErrorLine|aria-(?:live|busy|disabled)|role="(?:alert|status)"/i,
      },
      // 押した結果や、押せない間のことを忘れたボタンは、上の語を1つも持たない
      { paths: [COMPONENTS], lines: PRESSED, items: ["M4", "M5"] },
      // 後から出る文も、伝え忘れれば、上の語を持たない
      { paths: [COMPONENTS], lines: LATE_TEXT, items: ["4.1.3", "M4"] },
      // 知らせを、いつ読み上げに出すかを決める所
      { paths: ["src/lib/ui/{readable,open-dialogs,reread.svelte}.ts"] },
    ],
    "Forms and mistakes": [
      {
        paths: [
          "src/lib/auth/SignInForm.svelte",
          "src/lib/memos/MemoForm.svelte",
          "src/lib/ui/TooLongAlert.svelte",
          "src/lib/categories/{AddCategory,CategoryNameInput,CategoryActions}.svelte",
          "src/lib/images/attach/**/*.svelte",
          "src/lib/theme/ThemeSelect.svelte",
          "src/lib/ui/ConfirmDialog.svelte",
        ],
        lines:
          /label|input|error|required|maxlength|autocomplete|placeholder|describedby|\bon[a-z]+[=}]/i,
      },
      // 上の一覧にまだない、新しいフォーム
      { paths: [COMPONENTS], lines: /<(?:input|textarea|form)\b/ },
    ],
    "Colors and contrast": [
      { paths: ["src/lib/theme/**/*.ts"] },
      { paths: ["src/app.css"], lines: /color|--[a-z]|outline|border|opacity|forced/ },
      {
        paths: [COMPONENTS],
        lines:
          /(?:text|bg|border|outline|ring|fill|stroke)-(?:base|primary|error|line|white|black|current|transparent|[a-z]+-\d{2})|btn-(?:primary|error|ghost)|opacity-|color/,
      },
    ],
    "Zoom, text size and turning the device": [
      { paths: ["src/lib/nav/shell/{AppShell,Sidebar}.svelte"] },
      {
        paths: [COMPONENTS, "src/app.css"],
        lines:
          /\b(?:min|max)-[wh]-|fixed|absolute|sticky|overflow|truncate|(?:sm|md|lg):|@media|font-size/,
      },
    ],
    "Mouse and touch": [
      {
        paths: [COMPONENTS, "src/lib/**/*.ts", "src/app.css"],
        lines: /pointer|mouse|touch|swipe|drag|hover|tooltip/i,
      },
      // 指で押す大きさを忘れたボタンは、上の語を1つも持たない
      { paths: [COMPONENTS], lines: CONTROL, items: ["2.5.8"] },
    ],
    "Time and motion": [
      {
        paths: [COMPONENTS, "src/lib/**/*.ts", "src/app.css"],
        lines:
          /transition|animat|@keyframes|motion|setTimeout|shownFor|spin|scroll(?:To|IntoView)/i,
      },
    ],
    "The same everywhere": [{ paths: ["src/lib/nav/**/*.svelte", "src/lib/ui/IconButton.svelte"] }],
  },
  architecture: {
    "Which part depends on which": [
      { paths: [".oxlintrc.json"], items: ["A1"] },
      { paths: CODE, lines: /from "(?:\.\.\/)+(?:src|sw|shared|worker|vite)\//, items: ["A2"] },
      { paths: [WORKER], lines: /from "\.\/(?:app|v1|trash|image-cleanup)/, items: ["A3"] },
      // 読み込んだだけで動く行
      {
        paths: [MODULES, "shared/**/*.ts", WORKER],
        lines:
          /^(?:await |void |[a-zA-Z.]+\()|^(?:export )?(?:const|let) \w+.* = (?:await |new |\$state\(.*(?:[\w.]+\(|navigator)|(?!z\.|sqliteTable|createRoute|\w+\.extend)[\w.]+(?:<.*>)?\()/,
        items: ["A7"],
      },
      { paths: [WORKER], lines: /globalThis|import\.meta|\bfrom "[^.#]/, items: ["A8"] },
      { paths: ["package.json"], lines: VERSION, items: ["A9"] },
      { paths: TEST_HELPERS, inTests: true, items: ["A10"] },
      { auditOnly: IMPORTS, items: ["A4", "A6"] },
      { auditOnly: PLACES, items: ["A5"] },
      { auditOnly: CODE_LIST, items: ["A64"] },
    ],
    "Where code sits": [
      { paths: TEST_HELPERS, inTests: true, items: ["A17"] },
      { paths: ["public/**/*", "index.html"], items: ["A18"] },
      { auditOnly: PLACES, items: ["A11", "A16"] },
      { auditOnly: CODE_LIST, items: ["A12", "A13", "A14", "A15", "A65", "A66"] },
    ],
    "One way in": [
      {
        paths: [COMPONENTS, MODULES, "sw/**/*.ts"],
        lines:
          /sendBeacon|EventSource|WebSocket|["`]\/api\/|location\.href|history\.go|\b(?:window|self|globalThis)\./,
        items: ["A19"],
      },
      { paths: [COMPONENTS], lines: /from "#shared\/(?:db|api|send)/, items: ["A20"] },
      { paths: ["shared/db.ts", DEVICE_DATA], items: ["A21"] },
      { paths: [COMPONENTS, MODULES, "shared/**/*.ts"], lines: /\bonline\b/i, items: ["A22"] },
      { paths: [COMPONENTS, MODULES], lines: /localStorage/, items: ["A23"] },
      {
        paths: [WORKER],
        lines: /\benv\.|\.prepare\(|cloudflare:workers|\bfetch\(/,
        items: ["A24"],
      },
      { paths: [WORKER], lines: /\.json\(|new Response|invalidRequest/, items: ["A25"] },
      {
        paths: [COMPONENTS, MODULES, "src/app.css"],
        lines:
          /IntersectionObserver|isComposing|pointer: |aria-live|role="(?:status|alert)"|Intl\.|toLocale|<svg/,
        items: ["A26"],
      },
    ],
    "Written twice": [
      {
        paths: [
          ...STORES,
          "worker/app/{memos,categories}.ts",
          "worker/v1/memos.ts",
          "shared/db/outbox.ts",
          "src/lib/memos/MemoForm.svelte",
          "src/lib/memos/card/{MemoCard,TrashCard}.svelte",
        ],
        lines: BEHAVIOR,
        items: ["A28"],
      },
      // import できない側か、できない側と値を合わせる所
      {
        paths: [
          "src/app.css",
          "index.html",
          "public/_headers",
          "{vite,cloudflare,drizzle}.config.ts",
          ".github/workflows/*.yml",
        ],
        items: ["A30"],
      },
      {
        paths: [COMPONENTS, MODULES, "shared/**/*.ts", WORKER],
        lines: /\bMAX_|\bMIN_|_LIMIT\b|_DAYS\b/,
        items: ["A31"],
      },
      { paths: ["shared/api.ts", "worker/validate.ts", "worker/app/**/*.ts"], items: ["A32"] },
      { auditOnly: CODE_LIST, items: ["A27", "A29"] },
    ],
    // 項目や画面や設定を足すと、直す場所が何か所もあるところ
    "A change, tried out": [
      { paths: ["shared/memo.ts"], items: ["A33", "A34", "A40"] },
      { paths: ["shared/category.ts"], items: ["A34", "A40"] },
      { paths: ["worker/schema.ts"], items: ["A33", "A39"] },
      { paths: ["src/lib/nav/routes.ts"], items: ["A35"] },
      {
        paths: ["worker/app/**/*.ts"],
        lines: /\.(?:get|post|put|patch|delete|route|use)\(/,
        items: ["A36"],
      },
      { paths: ["worker/v1/**/*.ts"], lines: /createRoute|\.openapi\(|\.use\(/, items: ["A37"] },
      { paths: ["app.config.ts"], items: ["A38"] },
    ],
    "Settings and configuration": [
      { paths: ["app.config.ts"], items: ["A41", "A42", "A44"] },
      { paths: ["cloudflare.config.ts"], items: ["A42", "A43", "A44", "A45", "A46", "A47", "A51"] },
      { paths: ["vite.config.ts"], items: ["A44", "A47", "A49", "A51"] },
      { paths: ["drizzle.config.ts"], items: ["A42", "A44"] },
      {
        paths: ["tsconfig.json", "*/tsconfig.json", ".agents/tsconfig.json"],
        items: ["A44", "A48"],
      },
      { paths: ["*/tsconfig.shipped.json"], items: ["A44", "A48", "A49"] },
      { paths: ["mise.toml"], items: ["A50"] },
      // mise そのものの版は、ワークフローが mise-action に渡す(version)
      { paths: [".github/workflows/*.yml"], lines: /mise|\bversion:/, items: ["A50"] },
      { paths: [".dev.vars.example"], items: ["A43"] },
      { paths: ["public/_headers"], items: ["A51"] },
    ],
    "The Worker": [{ paths: [WORKER] }],
    "What was promised": [
      {
        paths: ["openapi.yml", "worker/v1/**/*.ts", "worker/{validate,secret}.ts"],
        items: ["A54", "A55", "A56", "A57", "A58", "A59"],
      },
      { paths: ["shared/{memo,image}.ts"], items: ["A54", "A55", "A56", "A57"] },
      { paths: ["migrations/*.sql", "worker/schema.ts"], items: ["A60"] },
      { paths: ["cloudflare.config.ts", "worker/{image-keys,seq}.ts"], items: ["A63"] },
      {
        paths: ["shared/**/*.ts", MODULES, "sw/**/*.ts", "worker/app/auth.ts", "vite.config.ts"],
        lines:
          /DB_VERSION|DB_NAME|meep[-_:]|localStorage|BroadcastChannel|createObjectStore|cookie/i,
        items: ["A61", "A62", "A63"],
      },
    ],
  },
  bugs: {
    "Writing and editing": [
      {
        paths: [...STORES, "src/lib/memos/edit-history.svelte.ts", "shared/memo.ts"],
      },
      {
        paths: [
          ...TYPED_IN,
          "src/lib/memos/{TypedMemoGone,list/MemoList}.svelte",
          "src/lib/memos/undo-offer/**/*.svelte",
        ],
        lines: BEHAVIOR,
      },
      // 文字を打つ部品(TYPED_IN)にまだない、新しい欄。下の sync の E4 と H1 も同じ
      { paths: [COMPONENTS], lines: TEXT_FIELD },
    ],
    "Typing through an IME": [
      { paths: ["src/lib/{ime,autosize}.ts", "src/lib/memos/edit-history.svelte.ts"] },
      { paths: [COMPONENTS, MODULES], lines: KEYS },
    ],
    "Values at the edges": [
      {
        paths: [
          "shared/{memo,category,text,time,image}.ts",
          "worker/validate.ts",
          "worker/trash.ts",
          "src/lib/memos/card/{memo-name,memo-time}.ts",
          "src/lib/memos/card/link/**/*.ts",
          "src/lib/categories/category-name.ts",
          "src/lib/ui/length-label.ts",
          "src/lib/images/viewer/save-image.ts",
        ],
      },
      {
        // 端末の時計を読むもののうち、sync の D7 を読まないファイル
        paths: [
          "src/lib/sync/{sync,sync-status.svelte}.ts",
          "src/lib/auth/unfinished-sign-out.ts",
          "shared/take-up-just-typed.ts",
        ],
        items: ["B17"],
      },
      { paths: ["src/lib/memos/MemoForm.svelte"], lines: /Date\.now/, items: ["B17"] },
      { paths: ["src/lib/memos/card/replace-text.ts"], items: ["B13"] },
      // 日数を数えるか、見せるところ。API の説明も、消えるまでの日数を書く
      {
        paths: [COMPONENTS, MODULES, "worker/v1/**/*.ts"],
        lines: /\bDAY_MS\b|_DAYS\b/,
        items: ["B16", "B17", "B18", "B19"],
      },
    ],
    "Features that meet": [
      {
        paths: [
          "src/App.svelte",
          "src/lib/nav/**/*",
          "src/lib/images/attach/**/*",
          "src/lib/images/viewer/viewer.svelte.ts",
          "src/lib/memos/list/{IncrementalList,MemoList,TrashList}.svelte",
          "src/lib/memos/card/{MemoCard.svelte,card-attachments.ts,card-focus.svelte.ts}",
          "src/lib/ui/ConfirmDialog.svelte",
        ],
        lines: BEHAVIOR,
      },
      // 新しい部品は、上に並ばない。開いている間にほかのことが起きる層を使えば、見る
      {
        paths: [COMPONENTS, MODULES],
        lines: /<ConfirmDialog|<dialog|popover|openBackLayer\(/,
      },
      { paths: [COMPONENTS, MODULES], lines: /Escape|onkeydown/, items: ["B25"] },
    ],
    Timing: [
      {
        paths: [COMPONENTS, MODULES, "shared/**/*.ts", "sw/**/*.ts"],
        lines:
          /\bawait\b|\.then\(|\.finally\(|setTimeout|clearTimeout|\bon(?:click|submit|pointer|key)|\$effect|new Map|new Set/,
      },
      // 書いていた所から離れたときの動き。並びを動かすなら、押し終えるまで待つ
      { paths: [COMPONENTS, MODULES], lines: /onblur|focusout|afterPress/, items: ["B30"] },
    ],
    Svelte: [
      {
        paths: [COMPONENTS, STATES],
        lines:
          /\$(?:state|derived|effect|props|bindable)|\{#(?:each|key)|\{@attach|untrack|onMount/,
      },
    ],
    "Layout that code measures": [
      {
        paths: [
          "src/lib/{autosize,near,text-style}.ts",
          "src/lib/memos/list/IncrementalList.svelte",
          "src/lib/memos/card/collapsible.svelte.ts",
          "src/lib/memos/card/link/{LinkUnderlines.svelte,OpenLinkBubble.svelte,link-bubble.svelte.ts,text-position.ts}",
          "src/lib/ui/tooltip.ts",
        ],
      },
      {
        paths: [COMPONENTS, MODULES],
        lines:
          /getBoundingClientRect|(?:scroll|offset|client)(?:Height|Width|Top)|ResizeObserver|IntersectionObserver/,
      },
    ],
    Images: [{ paths: ["src/lib/images/**/*", "shared/image.ts"] }],
    "What the app says": [{ paths: [COMPONENTS, MODULES], lines: JAPANESE }],
    "The Worker on its own": [
      { paths: ["worker/{validate,synced,trash,image-cleanup}.ts", ...SERVER_ROUTES] },
    ],
    "The scripts": [
      { paths: SCRIPTS, items: ["B57", "B58", "B59", "B60", "B61", "B62"] },
      { paths: ["vite/**/*.ts"], items: ["B63"] },
      { paths: ["lefthook.yml"], items: ["B59", "B61"] },
      // scripts の行。値が、空白のあるコマンドになる
      { paths: ["package.json"], lines: /": "[a-z]\S* /, items: ["B59", "B61"] },
    ],
    Browsers: [
      {
        paths: [COMPONENTS, MODULES, DEVICE_DATA],
        lines: /blur|focus|clipboard|navigator\.|indexedDB|:open|@supports/i,
      },
      { paths: ["src/lib/memos/card/replace-text.ts"], items: ["B64"] },
    ],
  },
  // .github/ のほかの文書(.md)を読むのは、この観点だけ。スキルと基準と AGENTS.md も文書とし、足す見出しはここで決める。
  // 正しさ・名前・リンク・重複は、REVIEWING.md の文書の一覧が見る(TEXT_LIST)。変更で読むのは、人やエージェントが
  // そのとおりに動く文書で、読む人が迷うか、途中で止まるかを見る項目と、決まったコードと読み比べる項目
  // (INSTALL.md と deploy.ts、スキルとそのスクリプトなど)だけ
  docs: {
    "What each document states": [
      { paths: ["docs/INSTALL.md"], items: ["W2", "W3", "W4"] },
      { paths: ["docs/{CONTRIBUTING,MAINTAINING}.md"], lines: COMMANDS, items: ["W5"] },
      { paths: ["openapi.yml"], items: ["W7"] },
      { auditOnly: TEXT_LIST, items: ["W1", "W6", "W8", "W9", "W10", "W11"] },
    ],
    "Names and links": [{ auditOnly: TEXT_LIST }],
    Steps: [
      { paths: ["docs/INSTALL.md"], lines: COMMANDS, items: ["W21", "W22", "W26", "W27"] },
      { paths: ["docs/{CONTRIBUTING,MAINTAINING}.md"], lines: COMMANDS, items: ["W26", "W27"] },
      { paths: SKILL_PAGES, lines: COMMANDS, items: ["W24", "W26", "W27"] },
      { auditOnly: TEXT_LIST, items: ["W23", "W25"] },
    ],
    "What is missing": [
      { paths: ["app.config.ts", ".dev.vars.example", "vitest.config.ts"], items: ["W31"] },
      { paths: ["scripts/**/*.ts"], lines: /\bUSAGE\b|usage: /, items: ["W31"] },
      {
        paths: ["scripts/{deploy,update,secrets-file}.ts", "vite/**/*.ts"],
        lines: /\bthrow\b|Error|printFailure/,
        items: ["W32"],
      },
      { paths: [DEVICE_DATA, "worker/schema.ts", "worker/v1/**/*.ts"], items: ["W33"] },
    ],
    "How it reads": [{ auditOnly: TEXT_LIST }],
    "Documents against each other": [
      { paths: RULES, items: ["W42", "W44", "W45"] },
      { auditOnly: TEXT_LIST, items: ["W41", "W43"] },
    ],
    "Where text goes": [
      { paths: RULES, items: ["W53", "W54", "W56"] },
      { paths: ["README.md"], items: ["W53", "W54", "W55"] },
      { paths: [".agents/skills/review-pr/scripts/groups.ts"], items: ["W56"] },
      { auditOnly: TEXT_LIST, items: ["W51", "W52"] },
    ],
    "AGENTS.md": [{ paths: ["AGENTS.md"] }],
    "The work-issue and review-pr skills": [
      { paths: [".agents/skills/{work-issue,review-pr}/*.md"], items: ["W73"] },
      // この見出しの下にあるが、ほかのスキルと docs/ にも当てる項目
      { paths: ["docs/*.md", ...SKILL_PAGES], lines: COMMANDS, items: ["W74"] },
      { paths: [".agents/skills/{work-issue,review-pr}/scripts/**/*.ts"], items: ["W71"] },
      { auditOnly: TEXT_LIST, items: ["W72"] },
    ],
    "The audit skills": [
      { paths: [".agents/skills/audit/*.md"], items: ["W81"] },
      { paths: [".agents/criteria/**/*.md"], items: ["W83", "W84", "W87", "W89"] },
      { paths: [".agents/skills/audit-*/left-out.md"], items: ["W86", "W87"] },
      { paths: [".agents/skills/audit-*/*.md"], items: ["W88"] },
      {
        auditOnly: "前の監査からアプリに増えたものの全部と比べないと分からない",
        items: ["W85"],
      },
      {
        paths: [
          ".agents/skills/audit*/scripts/**/*.ts",
          ".agents/skills/audit/running-the-app.md",
          ".agents/skills/audit-*/{SKILL,trying-out}.md",
        ],
        items: ["W82"],
      },
    ],
  },
  operations: {
    "Part 1: the first deploy": [
      { paths: ["scripts/deploy.ts"] },
      { paths: ["app.config.ts"], items: ["K8", "K9", "K10"] },
      { paths: ["cloudflare.config.ts"], items: ["K9", "K10", "K13"] },
      { paths: ["vite/app-config.ts"], items: ["K8", "K11"] },
      { paths: [".dev.vars.example", "scripts/secrets-file.ts"], items: ["K6"] },
    ],
    "Part 2: updates": [
      { paths: ["scripts/update.ts"] },
      { paths: ["scripts/deploy.ts"], items: ["K22", "K23", "K30"] },
      { paths: ["migrations/*.sql"], items: ["K26", "K27", "K28", "K29"] },
    ],
    "Part 3: the daily jobs": [
      { paths: DAILY_JOBS },
      { paths: ["worker/index.ts", "cloudflare.config.ts"], lines: /scheduled|triggers|cron/i },
    ],
    "Part 4: the free plan": [
      { paths: ["shared/{memo,category,image}.ts"], lines: /\bMAX_/, items: ["K54"] },
      { paths: ["shared/{send,api}.ts"], items: ["K56", "K57", "K58", "K59", "K60"] },
      { auditOnly: ACCOUNT, items: ["K51", "K52", "K53", "K55", "K61", "K62", "K63"] },
    ],
    "Part 5: what the logs show": [
      { paths: [WORKER], lines: /console\.|onError|\bcatch\b|scheduled/ },
      { paths: ["cloudflare.config.ts"], lines: /observability|logs/ },
    ],
    "Part 6: getting data back": [
      { paths: ["docs/INSTALL.md"], items: ["K95", "K98", "K102"] },
      { paths: ["worker/{seq,app/changes}.ts"], items: ["K92"] },
      { paths: ["worker/image-cleanup.ts"], items: ["K93", "K94"] },
      { paths: ["worker/trash.ts"], items: ["K100"] },
      { paths: ["src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts"], items: ["K101"] },
      {
        paths: ["cloudflare.config.ts", "scripts/deploy.ts"],
        lines: /resourceName|database|bucket/i,
        items: ["K97", "K99"],
      },
      {
        auditOnly: "データベースを戻すか、入れ物を空にして、何台もの端末で試さないと分からない",
        items: ["K91", "K96"],
      },
    ],
    "Part 7: releases": [
      { paths: ["package.json"], lines: /^\s*"version":/, items: ["K111", "K115"] },
      // 1つの変更だけでも、途中のまま main に入ることがある
      { paths: [COMPONENTS, MODULES, "shared/**/*.ts", "sw/**/*.ts", WORKER], items: ["K118"] },
      { paths: ["docs/INSTALL.md"], items: ["K112", "K117"] },
      { paths: ["docs/MAINTAINING.md"], lines: COMMANDS, items: ["K113"] },
      {
        auditOnly:
          "公開したリリースと、その間の変更の全部を見ないと決まらない。リリースする人には docs/MAINTAINING.md の Releasing が求める",
        items: ["K114", "K116"],
      },
    ],
    "Part 8: license notices": [
      { paths: ["vite/licenses.ts"] },
      { paths: ["vite/license-texts/**/*"], items: ["K122"] },
      // 依存を足すか替えるとき。版を上げただけの行も当たる
      { paths: ["package.json"], lines: VERSION, items: ["K121", "K122", "K125"] },
    ],
  },
  // 時間・メモリ・CPU の値は、大きなデータを作って何度も測らないと決まらず、ほかの作業と一緒には測れない。
  // そこは監査に任せ(LARGE_MEEP)、変更では、差分と周りのコードから、増える仕事に気づける項目だけを読む
  performance: {
    "Part 1: opening the app": [
      {
        paths: ["index.html", "src/{main,start}.ts", "src/App.svelte"],
        items: ["P1", "P2", "P7", "P8", "P9"],
      },
      { paths: ["sw/**/*.ts"], items: ["P3", "P11"] },
      { paths: ["vite.config.ts"], items: ["P9", "P12"] },
      { paths: ["public/_headers"], items: ["P10"] },
      { auditOnly: LARGE_MEEP, items: ["P4", "P5", "P6"] },
    ],
    "Part 2: using it with many entries": [
      {
        paths: [
          ...STORES,
          "src/lib/by-id.ts",
          "src/lib/memos/list/{IncrementalList,MemoList}.svelte",
        ],
        items: ["P25", "P31", "P32", "P33"],
      },
      {
        paths: ["src/lib/memos/card/**/*", "src/lib/memos/list/IncrementalList.svelte"],
        lines: /\$effect|\$derived|\{#key/,
        items: ["P22", "P34"],
      },
      {
        paths: [COMPONENTS, MODULES],
        lines: /getBoundingClientRect|scrollHeight|getComputedStyle/,
        items: ["P35"],
      },
      {
        paths: [COMPONENTS, MODULES],
        lines: /ResizeObserver|IntersectionObserver|\bon(?:scroll|resize|pointermove|keydown)\b/,
        items: ["P36"],
      },
      { paths: [COMPONENTS, "src/app.css"], lines: /transition|animat|@keyframes/, items: ["P37"] },
      {
        auditOnly: LARGE_MEEP,
        items: ["P21", "P23", "P24", "P26", "P27", "P28", "P29", "P30", "P38"],
      },
    ],
    "Part 3: images": [
      {
        paths: [
          "src/lib/images/**/*",
          "src/lib/memos/card/CardThumbnail*.svelte",
          "shared/image.ts",
          "worker/app/images.ts",
        ],
      },
    ],
    "Part 4: staying open": [
      { paths: ["src/lib/sync/sync.ts"], items: ["P51", "P52", "P53", "P54"] },
      {
        paths: [COMPONENTS, MODULES, "shared/**/*.ts"],
        lines: /setInterval/,
        items: ["P51", "P52", "P53"],
      },
      { paths: [MODULES, "shared/**/*.ts"], lines: /new (?:Svelte)?(?:Map|Set)\b/, items: ["P57"] },
      { paths: [COMPONENTS], lines: /animate-/, items: ["P59"] },
      { auditOnly: LARGE_MEEP, items: ["P55", "P56", "P58"] },
    ],
    "Part 5: the data on the device and on its way": [
      {
        paths: [DEVICE_DATA, "shared/{send,api}.ts"],
        items: ["P63", "P64", "P65", "P66", "P67", "P68", "P69"],
      },
      { auditOnly: LARGE_MEEP, items: ["P61", "P62"] },
    ],
    "Part 6: the server": [
      { paths: ["worker/schema.ts", "migrations/*.sql"], items: ["P76", "P77", "P78", "P79"] },
      { paths: DAILY_JOBS, items: ["P74", "P75"] },
      { paths: ["worker/app/images.ts"], items: ["P80", "P81"] },
      { paths: ["worker/app/auth.ts"], items: ["P82"] },
      { auditOnly: LARGE_MEEP, items: ["P73", "P83"] },
      { auditOnly: "デプロイしないと測れない", items: ["P84"] },
      {
        paths: [WORKER],
        lines: /\.(?:select|from|where|batch|insert|update|delete)\(|sql`/,
        items: ["P71", "P72", "P75", "P76", "P79"],
      },
    ],
    "Part 7: the app's size": [
      { paths: ["vite.config.ts"], items: ["P93", "P94", "P96"] },
      { paths: ["package.json"], lines: VERSION, items: ["P91", "P93"] },
      { paths: ["public/**/*"], items: ["P97"] },
      { auditOnly: "ビルドしたアプリを開き、動いた割合を測らないと分からない", items: ["P92"] },
      { auditOnly: CODE_LIST, items: ["P95"] },
      {
        auditOnly:
          "docs/CODE.md の App size と Comments が、増えた大きさと、決めた数のわけを、変更ごとに求める",
        items: ["P98", "P99"],
      },
    ],
  },
  refactoring: {
    // 一覧 Code にあるものは、そちらで見る。ここで読むのは、一覧にないもの
    Size: [
      { paths: CODE, items: ["C79", "C80", "C81"] },
      { auditOnly: CODE_LIST, items: ["C1", "C2", "C3", "C4", "C6", "C7", "C8", "C9"] },
    ],
    State: [
      {
        paths: CODE,
        lines:
          /\$state|^\s*(?:export )?let\b|^\s*(?:private |readonly |static |#\w+[:; =])|\bclass \w+ /,
        items: ["C10", "C11", "C12", "C13", "C14", "C15", "C16"],
      },
      {
        paths: CODE,
        lines: /(?:function|const) (?:is|has|get|find)[A-Z]|\bget \w+\(/,
        items: ["C17"],
      },
    ],
    "Conditions and failures": [
      { paths: CODE, lines: /\bswitch\b|\bcase\b|\.kind\b|\.type\b/, items: ["C19"] },
      { paths: CODE, lines: /&&.*&&|\|\|.*\|\||!\(/, items: ["C20"] },
      { paths: CODE, lines: /\bif \(|\{#if/, items: ["C21"] },
      { paths: CODE, lines: /\btry\b|\bcatch\b|\bthrow\b/, items: ["C22", "C23"] },
      { paths: CODE, lines: /\.then\(/, items: ["C24"] },
      { auditOnly: CODE_LIST, items: ["C18"] },
    ],
    Repetition: [{ auditOnly: CODE_LIST }],
    Names: [
      {
        paths: CODE,
        lines: /\b(?:const|let|function)\b|\w\??: (?:boolean|number|string)\b/,
        items: ["C33", "C34", "C35"],
      },
      { auditOnly: CODE_LIST, items: ["C31", "C32", "C36", "C37"] },
    ],
    Order: [
      { paths: CODE, lines: /^\s+(?:const|let)\b/, items: ["C39"] },
      { auditOnly: CODE_LIST, items: ["C38"] },
    ],
    // コメントの行は選ぶときに見えないため、行では絞らない
    Comments: [
      { paths: CODE, items: ["C43", "C45", "C46"] },
      { auditOnly: CODE_LIST, items: ["C42", "C44"] },
      { auditOnly: TEXT_LIST, items: ["C40"] },
    ],
    Form: [
      { auditOnly: "docs/CODE.md、docs/UI.md、records.md に書いてあり、項目はそこを指すだけ" },
    ],
    Types: [
      { paths: CODE, items: ["C48"] },
      { paths: CODE, lines: /\?: |\bnull\b|\bundefined\b/, items: ["C50", "C53"] },
      {
        paths: [
          "worker/{schema,validate}.ts",
          "worker/{app,v1}/**/*.ts",
          "shared/{memo,category,image}.ts",
          "shared/db/schema.ts",
        ],
        lines: /\bz\.|sqliteTable|\binterface\b|\btype\b|^\s+\w+\??: /,
        items: ["C54"],
      },
      { auditOnly: CODE_LIST, items: ["C47", "C49", "C51", "C52"] },
    ],
    "Offered, and dead": [
      {
        paths: [
          DEVICE_DATA,
          "shared/build.ts",
          "src/lib/{storage,theme}/**/*.ts",
          "src/lib/sync/{update,outdated,close-when-outdated.svelte}.ts",
        ],
        items: ["C58"],
      },
      {
        paths: CODE,
        lines: /\bfunction\b.*\): (?!void|Promise<void>)|\w\??: \([^)]*\) => /,
        items: ["C59"],
      },
      { auditOnly: CODE_LIST, items: ["C55", "C56", "C57", "C60", "C61"] },
    ],
    Worth: [{ auditOnly: CODE_LIST }],
    // REVIEWING.md にはない、Svelte の決まり
    Components: [
      {
        paths: [COMPONENTS],
        lines: /\$effect|addEventListener|querySelector|\{#key|<svelte:|\buse:/,
      },
    ],
    "The Worker and the scripts": [
      { paths: [WORKER], items: ["C73", "C74"] },
      { paths: SCRIPTS, items: ["C75", "C76"] },
    ],
  },
  security: {
    "Signing in": [
      {
        paths: [
          "worker/app/{auth,sign-in-throttle,source-key}.ts",
          "worker/secret.ts",
          "src/lib/auth/SignInForm.svelte",
        ],
      },
      {
        paths: [".dev.vars.example", "scripts/secrets-file.ts"],
        items: ["6.2.1", "6.3.2", "6.2.5"],
      },
    ],
    "Staying signed in": [
      {
        paths: [
          "worker/app/auth.ts",
          "src/lib/auth/{session.svelte,sign-out,unfinished-sign-out,signed-in-mark}.ts",
        ],
      },
    ],
    "What a request may do": [{ paths: [...SERVER_ROUTES, "worker/{validate,secret,synced}.ts"] }],
    Overuse: [{ paths: SERVER_ROUTES }],
    Injection: [
      {
        paths: [WORKER, "shared/api.ts"],
        items: ["1.2.4", "1.1.1", "1.3.2", "1.5.2", "1.3.6"],
      },
      { paths: ["vite/**/*.ts", "index.html"], items: ["1.1.2", "1.3.2", "1.3.6"] },
      { paths: ["src/lib/memos/card/link/**/*"], items: ["1.1.1", "1.1.2"] },
      // Shell を通せば値は別々の引数になるが、- で始まる値は、それでもオプションになる。
      // 引数だけの行が変わることもあるので、コマンドを呼ぶ行に限らない
      { paths: SCRIPTS, items: ["1.2.5"] },
      {
        paths: [COMPONENTS, MODULES],
        lines: /@html|innerHTML|href=|src=|JSON\.parse/,
        items: ["1.1.1", "1.1.2", "1.5.2", "1.3.6"],
      },
    ],
    Images: [
      {
        paths: [
          "src/lib/images/{resize,webp,load}.ts",
          "src/lib/images/attach/**/*.ts",
          "src/lib/images/viewer/save-image.ts",
          "worker/app/images.ts",
          "worker/image-{cleanup,keys}.ts",
        ],
      },
    ],
    "Response headers": [{ paths: ["public/_headers"] }, { paths: [WORKER], lines: /header/i }],
    "What stays on a device": [
      { paths: ["src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts"] },
      { paths: ["src/start.ts"], items: ["14.3.1"] },
      { paths: [DEVICE_DATA], items: ["14.3.1", "14.3.3", "M4"] },
      { paths: ["sw/**/*.ts"], items: ["14.3.1", "14.3.2", "M3", "M4", "M6"] },
      {
        paths: [MODULES, COMPONENTS],
        lines: /localStorage|BroadcastChannel|postMessage/i,
        items: ["14.3.1", "14.3.3", "3.5.5"],
      },
      {
        paths: ["vite.config.ts", WORKER],
        lines: /Cache-Control|workbox/i,
        items: ["14.3.2", "M3"],
      },
    ],
    "Secrets and hashing": [
      {
        paths: [
          "worker/secret.ts",
          "worker/app/{auth,source-key}.ts",
          "scripts/{deploy,secrets-file}.ts",
          ".dev.vars.example",
        ],
      },
    ],
    "Errors and logs": [{ paths: [WORKER], lines: /console\.|onError|\bcatch\b|throw|error/i }],
    "What leaves the app, and what is deleted": [
      {
        paths: [
          ...DAILY_JOBS,
          "worker/app/{memos,changes,images}.ts",
          "src/lib/memos/card/link/**/*",
        ],
      },
    ],
    "Packages and the build": [
      { paths: ["package.json", "package-lock.json", ".npmrc"], items: ["15.1.1", "15.1.2", "M7"] },
      { paths: ["scripts/deploy.ts"], items: ["13.4.1", "M7", "M16"] },
      { paths: ["cloudflare.config.ts"], items: ["M16"] },
      { paths: ["scripts/update.ts"], items: ["M7", "M8"] },
    ],
    GitHub: [{ paths: [".github/**/*"] }],
  },
  sync: {
    "Not sent": [
      { paths: ["shared/{send,api}.ts", "src/lib/sync/{sync,after-closing}.ts"] },
      { paths: ["sw/**/*.ts"], items: ["N1", "N4", "N6", "N7"] },
      { paths: ["src/lib/sync/send-lock.ts"], items: ["N6", "N7"] },
      { paths: ["src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts"], items: ["N10"] },
      { paths: ["worker/{validate,synced}.ts", "worker/app/**/*.ts"], items: ["N5"] },
    ],
    "Sent twice or late": [
      {
        paths: [
          "worker/synced.ts",
          "worker/app/{memos,categories}.ts",
          DEVICE_DATA,
          "shared/send.ts",
        ],
      },
      { paths: ["worker/app/changes.ts"], items: ["R6"] },
      { paths: ["worker/seq.ts"], items: ["R1", "R2"] },
      { paths: ["worker/app/images.ts"], items: ["R1", "R2", "R5"] },
      { paths: ["src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts"], items: ["R7"] },
    ],
    "Closed halfway": [
      {
        paths: [
          ...STORES,
          DEVICE_DATA,
          "src/lib/storage/**/*.ts",
          "shared/take-up-just-typed.ts",
          "src/lib/sync/after-closing.ts",
          "sw/send-left.ts",
          "src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts",
          "src/lib/images/attach/attachments.svelte.ts",
        ],
      },
      { paths: ["shared/send.ts"], items: ["H3", "H5", "H6"] },
      // 途中で閉じたサインアウトの続きを、始めるときにする
      { paths: ["src/start.ts"], items: ["H3"] },
      { paths: ["src/lib/sync/send-lock.ts"], items: ["H6"] },
      { paths: TYPED_IN, lines: BEHAVIOR, items: ["H1"] },
      { paths: [COMPONENTS], lines: TEXT_FIELD, items: ["H1"] },
    ],
    "Another tab": [
      {
        paths: [
          ...STORES,
          "src/lib/sync/other-tabs.ts",
          "shared/change-notice.ts",
          "sw/send-left.ts",
          "src/lib/storage/{edit,card,shared}-locks.ts",
          "src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts",
        ],
      },
      { paths: ["shared/send.ts", "src/lib/sync/sync.ts"], items: ["T4", "T5"] },
      { paths: ["src/lib/sync/send-lock.ts"], items: ["T4"] },
      { paths: ["src/lib/sync/sync-status.svelte.ts"], items: ["T1"] },
      // サインアウトするタブが、ほかのタブに端末の保存を手放させる
      { paths: ["shared/db/connection.ts"], items: ["T5", "T6"] },
      { paths: ["src/lib/memos/card/replace-text.ts"], items: ["T2"] },
      {
        paths: ["src/lib/memos/card/{CardBody,MemoCard}.svelte"],
        lines: /replaceText|Conversion\(|blurBody|arrivedBody/,
        items: ["T2"],
      },
    ],
    "Another device": [
      {
        paths: [
          ...STORES,
          DEVICE_DATA,
          "worker/synced.ts",
          "worker/app/{memos,categories,changes}.ts",
        ],
      },
      { paths: DAILY_JOBS, items: ["D5", "D6", "D7", "D9", "D10"] },
      { paths: ["src/lib/sync/sync.ts"], items: ["D8", "D9", "D11"] },
      { paths: ["worker/seq.ts"], items: ["D9"] },
      { paths: ["src/lib/memos/card/replace-text.ts"], items: ["D8", "D11"] },
      {
        paths: ["src/lib/memos/card/{CardBody,MemoCard}.svelte"],
        lines: /replaceText|Conversion\(|blurBody|arrivedBody/,
        items: ["D8", "D11"],
      },
    ],
    "Old version": [
      {
        paths: [
          DEVICE_DATA,
          "shared/build.ts",
          "worker/app/build-check.ts",
          "src/lib/sync/{update,outdated,close-when-outdated.svelte}.ts",
          "sw/**/*.ts",
        ],
      },
    ],
    Storage: [
      { paths: [DEVICE_DATA, "shared/take-up-just-typed.ts", "src/lib/storage/**/*"] },
      { paths: ["sw/send-left.ts"], items: ["S1"] },
    ],
    "What the person is told, and the end": [
      {
        paths: [
          "src/lib/nav/shell/Notices.svelte",
          "src/lib/sync/{SyncButton,SyncStatus,WaitingMark}.svelte",
          "src/lib/sync/{first-receipt,sync-status}.svelte.ts",
        ],
        items: ["E1", "E2", "E3"],
      },
      { paths: ["src/lib/sync/send-lock.ts"], items: ["E1"] },
      {
        paths: [
          ...STORES,
          ...TYPED_IN,
          "src/lib/memos/card/replace-text.ts",
          "shared/db/{received,drafts,unsaved}.ts",
        ],
        items: ["E4"],
      },
      { paths: [COMPONENTS], lines: TEXT_FIELD, items: ["E4"] },
    ],
  },
  tests: {
    "What runs": [
      { paths: [".github/workflows/ci.yml"], items: ["T1", "T2", "T3", "T4", "T9"] },
      { paths: ["vitest.config.ts"], items: ["T1", "T5", "T6", "T7"] },
      { paths: ["lefthook.yml"], items: ["T2"] },
      { paths: ["vite.config.ts", "public/_headers", "sw/**/*.ts"], items: ["T10"] },
      {
        paths: TESTS,
        inTests: true,
        lines: /new Date\(|\.get(?:Hours|Date|Day|Month)\(|Intl\.|toLocale|formatMemoTime\(/,
        items: ["T8"],
      },
    ],
    "Unsteady and slow": [
      {
        paths: TESTS,
        inTests: true,
        lines: /\.not\.|\bnever\b|toEqual\(\[\]\)|toHaveLength\(0\)|toBeUndefined|toBeNull\(/,
        items: ["T14"],
      },
      {
        paths: TESTS,
        inTests: true,
        lines: /Date\.now|new Date\(|performance\.now/,
        items: ["T16"],
      },
      { auditOnly: RECORDS, items: ["T11", "T12", "T15", "T17"] },
      {
        paths: TESTS,
        inTests: true,
        lines: /waitFor|\bpoll\(|expect\.element|\bgate\(/,
        items: ["T18"],
      },
      { auditOnly: TESTS_LIST, items: ["T13"] },
    ],
    Fakes: [
      { paths: ["src/test/fake-*.ts"], inTests: true, items: ["T20", "T21"] },
      { paths: ["src/test/browser.ts"], inTests: true, items: ["T22"] },
      {
        paths: [
          "shared/test/**/*.ts",
          "src/test/{indexeddb,when-reading-all,write-between-reads}.ts",
        ],
        inTests: true,
        items: ["T23", "T24", "T25"],
      },
      {
        paths: ["worker/**/*.test.ts", "worker/test/**/*.ts"],
        inTests: true,
        lines: /\.batch\(|scheduled|\bheaders\b|\bR2|\bD1/,
        items: ["T26"],
      },
      {
        paths: ["{scripts,.agents}/**/*.test.ts"],
        inTests: true,
        lines: /fakeShell/,
        items: ["T27"],
      },
      { auditOnly: TESTS_LIST, items: ["T19"] },
    ],
    "Passing for the wrong reason": [
      {
        paths: TESTS,
        inTests: true,
        items: ["T28", "T29", "T30", "T31", "T32", "T36"],
      },
      {
        paths: TESTS,
        inTests: true,
        lines: /allowFocusLoss|spyOn\(console/,
        items: ["T39"],
      },
      { paths: TEST_HELPERS, inTests: true, items: ["T42"] },
      { auditOnly: TESTS_LIST, items: ["T33", "T34", "T35", "T37", "T38", "T40", "T41"] },
    ],
    "How they are written": [{ auditOnly: `${TESTS_LIST}。言語は records.md と docs/CODE.md` }],
    "What a device keeps and sends": [
      {
        paths: [MODULES, COMPONENTS, "shared/**/*.ts"],
        lines: /BroadcastChannel|"meep\b/,
        items: ["T54"],
      },
      {
        auditOnly: BRANCHES,
        items: ["T43", "T44", "T45", "T46", "T47", "T48", "T49", "T50", "T51", "T52", "T53", "T55"],
      },
    ],
    "The Worker": [{ auditOnly: BRANCHES }],
    "What the app shows": [{ auditOnly: BRANCHES }],
    "The build and the scripts": [
      { paths: [".agents/skills/{work-issue,review-pr}/scripts/**/*.ts"], items: ["T85"] },
      { paths: [".agents/skills/audit*/scripts/**/*.ts"], items: ["T86"] },
      { auditOnly: BRANCHES, items: ["T82", "T83", "T84", "T87"] },
    ],
    Everywhere: [{ auditOnly: BRANCHES }],
  },
  usability: {
    Words: [{ paths: [COMPONENTS, MODULES], lines: JAPANESE }],
    "Sizes and places": [
      {
        paths: [COMPONENTS, "src/app.css"],
        lines:
          /size-|gap-|\b[pm][xytblr]?-\d|\b(?:min|max)-[wh]-|fixed|absolute|sticky|truncate|(?:sm|md|lg):|@media/,
      },
      // 指で押す大きさを忘れたボタンは、上の語を持つとは限らない
      { paths: [COMPONENTS], lines: CONTROL, items: ["U15"] },
      // 人が付けた名前や、書いた文を出す所
      { paths: [COMPONENTS], lines: /\{[\w.]*(?:name|text|body|label)\b/i, items: ["U19", "U20"] },
    ],
    "Looks and states": [
      {
        paths: [COMPONENTS, "src/app.css"],
        lines: /shadow|border|\bbg-|ring|<img|color/,
        items: ["U29"],
      },
      {
        paths: [COMPONENTS],
        lines: CONTROL,
        items: ["U30", "U31", "U32", "U36"],
      },
      { paths: ["index.html", "src/main.ts", "src/lib/theme/**/*"], items: ["U37"] },
      { paths: ["src/App.svelte", "src/lib/nav/**/*.svelte"], items: ["U38"] },
      // text-gray-500 のような、テーマにない色のクラスも。テーマの base-100 なども数字で終わるが、使わないのは枠線にだけ
      {
        paths: [COMPONENTS, "src/app.css"],
        lines:
          /#[0-9a-f]{3,8}\b|\brgb|oklch|\b(?:black|white)\b|-(?!base-)[a-z]{3,}-\d{2,3}\b|border-(?:[a-z]-)?base-/i,
        items: ["U35"],
      },
      { auditOnly: LOOK, items: ["U33", "U34"] },
    ],
    Waiting: [
      { paths: [COMPONENTS, STATES], lines: /busy|loading|spinner|BusyLabel/i },
      // 待っていることを見せ忘れたボタンは、上の語を1つも持たない
      { paths: [COMPONENTS], lines: PRESSED, items: ["U40"] },
      {
        paths: ["src/lib/images/**/*.svelte", "src/lib/memos/card/CardThumbnail*.svelte"],
        items: ["U43"],
      },
    ],
    "Nothing there, and failures": [
      {
        paths: [
          "src/lib/nav/shell/Notices.svelte",
          "src/lib/memos/{list/EmptyMessage,TypedMemoGone}.svelte",
          "src/lib/memos/undo-offer/**/*.svelte",
          "src/lib/images/attach/NotAttached.svelte",
          "src/lib/ui/{ClosableNotice,UndoNotice}.svelte",
          "src/lib/{storage,sync}/**/*.svelte",
        ],
        lines: BEHAVIOR,
      },
      // 消すボタンの色(btn-error)は、失敗ではない
      { paths: [COMPONENTS], lines: /ErrorLine|WarningIcon|(?<!btn-)error/i },
      { paths: [COMPONENTS], lines: LATE_TEXT, items: ["U47", "U48"] },
      { paths: [COMPONENTS], lines: /ShownFor|setTimeout/, items: ["U47", "U48"] },
    ],
    "What an action does": [
      {
        paths: [COMPONENTS],
        lines: /on(?:click|submit|confirm)|ConfirmDialog|Undo(?:Trash|RemoveImages)/,
      },
    ],
    "Finding one's way": [
      { paths: ["src/lib/nav/**/*", "src/lib/memos/card/CollapseToggle.svelte"], lines: BEHAVIOR },
    ],
    "Fingers and keyboards of phones": [
      // 欄に合うキーボードを選び忘れれば、下の属性の名前を1つも持たない
      { paths: [COMPONENTS], lines: TEXT_FIELD, items: ["U65"] },
      {
        paths: [COMPONENTS, MODULES, "src/app.css", "index.html"],
        lines:
          /inputmode|enterkeyhint|autocapitalize|touchAction|(?:on)?touch(?:start|move|end|cancel)|touch-(?:action|none|pan|manipulation)|swipe|mayFocusTextField|safe-area|viewport|overscroll/i,
      },
      // 文字の欄にフォーカスを移してよいかを確かめ忘れた行は、上の語を1つも持たない
      {
        paths: [COMPONENTS, MODULES],
        lines: /\b(?:try|re)?focus\w*\(/i,
        items: ["U64"],
      },
    ],
    "Other browsers": [
      {
        paths: [COMPONENTS, "src/app.css"],
        lines:
          /@supports|-webkit-|:open|:has|(?:\d|h-)[dsl]?vh|h-screen|popover|<dialog|<select|appearance/,
      },
    ],
  },
};
