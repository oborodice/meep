// 監査のチェックリストの見出しごとに、どこが変わったら、その下の項目をレビューで見るか。
// 見出しは全部載せる: 新しい見出しを足したときに、どちらにするかを必ず決めるため(groups.test.ts が確かめる)
import { JAPANESE } from "../../audit/scripts/japanese.ts";

export interface Trigger {
  // 変わったファイル。テストは、書いても当たらない(choose.ts が先に外す)
  paths: string[];
  // あれば、変わった行(コメントの行は除く)のどれかに合うときだけ
  lines?: RegExp;
  // あれば、見出しの下の、この番号の項目だけ。なければ全部
  items?: string[];
}

// 差分だけでは決まらない(全体を見る、動かし続ける、設定を調べる)か、REVIEWING.md と docs/ の決まりが、
// レビューで同じことを見る見出し
const AUDIT_ONLY: Trigger[] = [];

const COMPONENTS = "src/**/*.svelte";
const MODULES = "src/**/*.ts";
const STATES = "src/**/*.svelte.ts";
const STORES = [
  "src/lib/memos/{memos,draft,drafts}.svelte.ts",
  "src/lib/memos/undo-offer/**/*.svelte.ts",
  "src/lib/categories/categories.svelte.ts",
];
// 文字を打つ部品
const TYPED_IN = [
  "src/lib/memos/MemoForm.svelte",
  "src/lib/memos/card/{CardBody,MemoCard}.svelte",
  "src/lib/categories/{AddCategory,CategoryNameInput}.svelte",
];
const SCRIPTS = ["scripts/**/*.ts", ".agents/skills/*/scripts/**/*.ts"];
// スキルの、手順の文書。チェックリストは、項目が並ぶだけ。項目の中のコマンドは、REVIEWING.md の一覧(Accurate)が見る
const SKILL_PAGES = [".agents/skills/*/!(checklist).md"];
// 端末の保存。入口(shared/db.ts)は、名前を並べるだけのため入れない
const DEVICE_DATA = "shared/db/**/*.ts";
const WORKER = "worker/**/*.ts";
const SERVER_ROUTES = ["worker/index.ts", "worker/app/**/*.ts", "worker/v1/**/*.ts"];
const DAILY_JOBS = ["worker/trash.ts", "worker/image-cleanup.ts"];

// 手で打つか、写して動かすもの。文書の中の、例のスクリプトの行も
const COMMANDS = /```|`(?:npm|npx|node|git|gh) |^\$ |^(?:import|const|await|console)\b/;
// 動きの変更。見た目(クラス)だけの変更で、動きの項目を呼び出さないため
const BEHAVIOR =
  /=>|\bfunction\b|\$(?:state|derived|effect|props)|\bon[a-z]+=|\{[#@]|\bbind:|\b(?:await|return|if)\b/;
// package.json の、版の書かれた行
const VERSION = /"[\^~]?\d+\.\d+/;
const KEYS = /key(?:down|up)|beforeinput|oninput|onblur|isImeKey|composi/i;
const FOCUS = /focus|outline|tabindex|inert|keydown|disabled|<dialog|popover/i;

export const GROUPS: Record<string, Record<string, Trigger[]>> = {
  accessibility: {
    "With the keyboard alone": [
      { paths: ["src/lib/focus/**/*.ts", "src/lib/nav/back-layer.ts"] },
      { paths: [COMPONENTS, STATES], lines: FOCUS },
      // 押すと自分ごと消えるボタンや、消える一覧は、フォーカスの行き先を考えていないと、FOCUS の語を1つも持たない
      { paths: [COMPONENTS], lines: /\bonclick\b|\{#(?:if|each|key)|\{:else/, items: ["M1"] },
    ],
    "What a screen reader is given": [
      {
        paths: [COMPONENTS, "index.html"],
        lines:
          /aria-|role=|sr-only|alt=|<(?:button|a|img|input|select|h\d|ul|ol|li|label|nav|main|time|Icon\w*)\b/,
      },
    ],
    "What is announced": [
      {
        paths: [COMPONENTS, STATES],
        lines: /LiveRegion|announce|ErrorLine|aria-(?:live|busy|disabled)|role="(?:alert|status)"/i,
      },
      // 押した結果を伝え忘れたボタンは、上の語を1つも持たない
      { paths: [COMPONENTS], lines: /\bonclick\b/, items: ["M4"] },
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
          /label|input|error|required|maxlength|autocomplete|placeholder|describedby|\bon[a-z]+=/i,
      },
    ],
    "Colors and contrast": [
      { paths: ["src/lib/theme/**/*.ts"] },
      { paths: ["src/app.css"], lines: /color|--[a-z]|outline|border|opacity|forced/ },
      {
        paths: [COMPONENTS],
        lines:
          /(?:text|bg|border|outline|ring|fill|stroke)-(?:base|primary|error|line|white|black|current|transparent)|btn-(?:primary|error|ghost)|opacity-|color/,
      },
    ],
    "Zoom, text size and turning the device": [
      { paths: ["src/lib/nav/{AppShell,Sidebar}.svelte"] },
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
    "Which part depends on which": [{ paths: [".oxlintrc.json"], items: ["A1"] }],
    "Where code sits": AUDIT_ONLY,
    "One way in": AUDIT_ONLY,
    "Written twice": AUDIT_ONLY,
    // 項目や画面や設定を足すと、直す場所が何か所もあるところ
    "A change, tried out": [
      { paths: ["shared/memo.ts"], items: ["A33", "A34", "A40"] },
      { paths: ["shared/category.ts"], items: ["A34", "A40"] },
      { paths: ["worker/schema.ts"], items: ["A33", "A39"] },
      { paths: ["src/lib/nav/routes.ts"], items: ["A35"] },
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
          "src/lib/memos/{TypedMemoGone,MemoList}.svelte",
          "src/lib/memos/undo-offer/**/*.svelte",
        ],
        lines: BEHAVIOR,
      },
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
      { paths: ["src/lib/sync/sync-status.svelte.ts"], items: ["B17"] },
    ],
    "Features that meet": [
      {
        paths: [
          "src/App.svelte",
          "src/lib/nav/**/*",
          "src/lib/images/attach/**/*",
          "src/lib/images/viewer/viewer.svelte.ts",
          "src/lib/memos/{IncrementalList,MemoList,TrashList}.svelte",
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
          "src/lib/memos/IncrementalList.svelte",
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
    ],
  },
  // .github/ のほかの文書(.md)を読むのは、この観点だけ。スキルとチェックリストと AGENTS.md も文書とし、足す見出しはここで決める。
  // 正しさ・名前・リンク・重複は、REVIEWING.md の文書の一覧が見る。ここに載せるのは、人やエージェントが
  // そのとおりに動く文書で、読む人が迷うか、途中で止まるかを見る項目と、決まったコードと読み比べる項目
  // (INSTALL.md と deploy.ts、スキルとそのスクリプトなど)だけ
  docs: {
    "What each document states": [
      { paths: ["docs/INSTALL.md"], items: ["W2", "W3", "W4"] },
      { paths: ["docs/CONTRIBUTING.md"], lines: COMMANDS, items: ["W5"] },
      { paths: ["openapi.yml"], items: ["W7"] },
    ],
    "Names and links": AUDIT_ONLY,
    Steps: [
      { paths: ["docs/INSTALL.md"], lines: COMMANDS, items: ["W21", "W22", "W26", "W27"] },
      { paths: ["docs/CONTRIBUTING.md"], lines: COMMANDS, items: ["W26", "W27"] },
      { paths: SKILL_PAGES, lines: COMMANDS, items: ["W24", "W26", "W27"] },
    ],
    "What is missing": AUDIT_ONLY,
    "How it reads": AUDIT_ONLY,
    "Documents against each other": [
      { paths: ["AGENTS.md", "docs/*.md", ...SKILL_PAGES], items: ["W44", "W45"] },
    ],
    "Where text goes": AUDIT_ONLY,
    "AGENTS.md": [{ paths: ["AGENTS.md"], items: ["W63", "W65"] }],
    "The work-issue and review-pr skills": [
      { paths: [".agents/skills/{work-issue,review-pr}/*.md"], items: ["W73"] },
      // この見出しの下にあるが、ほかのスキルと docs/ にも当てる項目
      { paths: ["docs/*.md", ...SKILL_PAGES], lines: COMMANDS, items: ["W74"] },
      { paths: [".agents/skills/{work-issue,review-pr}/scripts/**/*.ts"], items: ["W71"] },
    ],
    "The audit skills": [
      { paths: [".agents/skills/audit/*.md"], items: ["W81"] },
      { paths: [".agents/skills/audit-*/checklist.md"], items: ["W84", "W87", "W89"] },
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
    "Part 4: the free plan": AUDIT_ONLY,
    "Part 5: what the logs show": [
      { paths: [WORKER], lines: /console\.|onError|\bcatch\b|scheduled/ },
      { paths: ["cloudflare.config.ts"], lines: /observability|logs/ },
    ],
    "Part 6: getting data back": AUDIT_ONLY,
    "Part 7: releases": AUDIT_ONLY,
    "Part 8: license notices": [
      { paths: ["vite/licenses.ts"] },
      { paths: ["vite/license-texts/**/*"], items: ["K122"] },
      // 依存を足すか替えるとき。版を上げただけの行も当たる
      { paths: ["package.json"], lines: VERSION, items: ["K121", "K122", "K125"] },
    ],
  },
  // 時間・メモリ・CPU の値は、大きなデータを作って何度も測らないと決まらず、ほかの作業と一緒には測れない。
  // そこは監査に任せ、ここには、差分と周りのコードから、増える仕事に気づける項目だけを載せる
  performance: {
    "Part 1: opening the app": [
      {
        paths: ["index.html", "src/{main,start}.ts", "src/App.svelte"],
        items: ["P1", "P2", "P7", "P8", "P9"],
      },
      { paths: ["sw/**/*.ts"], items: ["P3", "P11"] },
      { paths: ["vite.config.ts"], items: ["P9", "P12"] },
      { paths: ["public/_headers"], items: ["P10"] },
    ],
    "Part 2: using it with many memos": [
      {
        paths: [...STORES, "src/lib/by-id.ts", "src/lib/memos/{IncrementalList,MemoList}.svelte"],
        items: ["P25", "P31", "P32", "P33"],
      },
      {
        paths: ["src/lib/memos/card/**/*", "src/lib/memos/IncrementalList.svelte"],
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
    ],
    "Part 5: the data on the device and on its way": [
      {
        paths: [DEVICE_DATA, "shared/{send,api}.ts"],
        items: ["P63", "P64", "P65", "P66", "P67", "P68", "P69"],
      },
    ],
    "Part 6: the server": [
      { paths: ["worker/schema.ts", "migrations/*.sql"], items: ["P76", "P77", "P78", "P79"] },
      { paths: DAILY_JOBS, items: ["P74", "P75"] },
      { paths: ["worker/app/images.ts"], items: ["P80", "P81"] },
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
    ],
  },
  refactoring: {
    Size: AUDIT_ONLY,
    State: AUDIT_ONLY,
    "Conditions and failures": AUDIT_ONLY,
    Repetition: AUDIT_ONLY,
    Names: AUDIT_ONLY,
    Order: AUDIT_ONLY,
    Comments: AUDIT_ONLY,
    Form: AUDIT_ONLY,
    Types: AUDIT_ONLY,
    "Offered, and dead": AUDIT_ONLY,
    Worth: AUDIT_ONLY,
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
      { paths: ["src/lib/sync/send-lock.ts"], items: ["H6"] },
      { paths: TYPED_IN, lines: BEHAVIOR, items: ["H1"] },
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
          "src/lib/nav/Notices.svelte",
          "src/lib/sync/{SyncButton,SyncStatus,WaitingMark}.svelte",
          "src/lib/sync/{first-receipt,sync-status}.svelte.ts",
        ],
      },
      { paths: ["src/lib/sync/send-lock.ts"], items: ["E1"] },
    ],
  },
  tests: {
    "What runs": [
      { paths: [".github/workflows/ci.yml"], items: ["T1", "T2", "T3", "T4", "T9"] },
      { paths: ["vitest.config.ts"], items: ["T1", "T5", "T6", "T7"] },
      { paths: ["lefthook.yml"], items: ["T2"] },
    ],
    "Unsteady and slow": AUDIT_ONLY,
    Fakes: AUDIT_ONLY,
    "Passing for the wrong reason": AUDIT_ONLY,
    "How they are written": AUDIT_ONLY,
    "What a device keeps and sends": AUDIT_ONLY,
    "The Worker": AUDIT_ONLY,
    "What the app shows": AUDIT_ONLY,
    "The build and the scripts": AUDIT_ONLY,
    Everywhere: AUDIT_ONLY,
  },
  usability: {
    Words: [{ paths: [COMPONENTS, MODULES], lines: JAPANESE }],
    "Sizes and places": [
      {
        paths: [COMPONENTS, "src/app.css"],
        lines:
          /size-|gap-|\b[pm][xytblr]?-\d|\b(?:min|max)-[wh]-|fixed|absolute|sticky|truncate|(?:sm|md|lg):|@media/,
      },
    ],
    // 1つの変更で崩れるものは、UI.md の Look にある
    "Looks and states": AUDIT_ONLY,
    Waiting: [
      { paths: [COMPONENTS, STATES], lines: /busy|loading|spinner|BusyLabel/i },
      {
        paths: ["src/lib/images/**/*.svelte", "src/lib/memos/card/CardThumbnail*.svelte"],
        items: ["U43"],
      },
    ],
    "Nothing there, and failures": [
      {
        paths: [
          "src/lib/nav/Notices.svelte",
          "src/lib/memos/{EmptyMessage,TypedMemoGone}.svelte",
          "src/lib/memos/undo-offer/**/*.svelte",
          "src/lib/images/attach/NotAttached.svelte",
          "src/lib/ui/{ClosableNotice,UndoNotice}.svelte",
          "src/lib/{storage,sync}/**/*.svelte",
        ],
        lines: BEHAVIOR,
      },
      { paths: [COMPONENTS], lines: /ErrorLine|WarningIcon|error/i },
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
      {
        paths: [COMPONENTS, MODULES, "src/app.css", "index.html"],
        lines:
          /inputmode|enterkeyhint|autocapitalize|touch|swipe|mayFocusTextField|safe-area|viewport|overscroll/i,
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
