# Repeated blocks with jscpd

How the audits list blocks of code that have the same shape, also where names, strings and numbers differ, in a project with npm and Svelte, TypeScript or JavaScript. The tool is [jscpd](https://github.com/kucherenko/jscpd), a package of the project:

`npx --no -- jscpd --config <skills>/audit/scripts/code/jscpd.json`

It reads the `.svelte`, `.ts` and `.js` files below the folder that it is started in, without tests, imports and what git ignores, and writes nothing. It leaves out `.tsx` and `.jsx`, and doesn't compare a `.ts` file with a `.js` one.

`--no` keeps npx from downloading it: without it, the command stops with "missing packages". When `package.json` lists it, only the install of the project's packages is missing. Otherwise, adding it changes the project, so ask whoever you work for first. When you can't ask, or the answer is no, look for the blocks by hand, and say so in the report.

## Reading the list

- `a.ts 31-37 ~ 55-60` is one file with two places, `a.ts:80-87 ~ b.ts:66-74` two files. What two paths have in common at their beginning stands once, before a space: `src/ a.ts:1-9 ~ lib/b.ts:4-12`.
- The rows are in the order of their first place. A block that stands in many files makes a row for each pair: read its rows together, as one. Where the project's documents ask for that block in each file, such as the same end of every script, pass over them all.
- Two ranges of one file that are one line apart, such as `25-30 ~ 26-31`, are a list whose lines are alike: pass over them. Others that overlap, such as `7-12 ~ 12-18`, are mostly two blocks beside each other: read them.
- The list holds no code. The same command with `--reporters console-full --no-colors` and a folder at its end, such as `src`, prints the code of each pair in it, but none with a place outside the folder.
- A row is where to look. Blocks with little code aren't all there, also some of 10 to 16 short lines.
- "analyzed no files" doesn't mean that nothing is repeated. It also comes when a folder above the project is called `test`, `tests` or `__tests__`, since the settings that leave tests out look at the whole path: copy the project elsewhere.

## The settings

They are in [jscpd.json](jscpd.json), which holds no comments. Measured on an app with 375 files of code in January 2027, beside the 164 pairs of the script that did this before jscpd:

- `minTokens`: 35 gives 277 rows, without 17 of those pairs. 30 gives 409 rows, and 40 only 214, without 25 of the pairs.
- `minLines`: the default of 5 drops 41 rows, among them blocks of three or four long lines.
- `ignoreIdentifiers`: `blind` lets any name stand for any other. With `true`, a name has to stand for the same one throughout, and 19 of the pairs are missing.
- `ignorePattern`: without it, 246 more rows are lists of imports.
