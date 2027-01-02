# Architecture

The numbers are the criteria's own. A part is a piece of the codebase with a job of its own, mostly a top-level folder. A runtime is where code runs, such as the page, the browser's background or the server. The public API is whatever others build on, such as an API over HTTP, what a library exports, or a command's arguments and output, and what it offers counts as used. What the project's own document on the architecture says comes first. In a change, the items hold for the changed code, for code and commands in documents, and for the code right around it.

## Which part depends on which

Every change to an import, an export or a package, and every change that stops using one.

- **A1**: What the project says about which part may import which, and about what has only one entry point, is checked by a tool on every change, such as lint, and the check still covers all of it. Each exception is still needed, and lets through only what it is there for.
- **A2**: For each arrow between parts that the document on the architecture doesn't describe, a comment at the import, or at what is imported, says why; and what is imported loads and passes its type check in both environments.
- **A3**: What several parts build on imports none of them, so that each can change alone: only an entry that starts them does, or a file whose comment there says why. A helper of the tests may import the code that it serves and what that code builds on, but nothing that builds on it or stands beside it. Go through every folder that others build on, also those of the tests and the tools. Features that use each other are A6's.
- **A4**: [audit: shows only across all files] Where files import each other in a circle, no value is read before it is set, whichever of the files is loaded first. A check on every change, such as lint, names each new circle.
- **A6**: [audit: shows only across all files] Two feature folders that import each other do so for different jobs. It is wrong when the same data or decision goes back and forth, so that neither side can be understood or changed alone.
- **A7**: Loading a file starts nothing that its importers don't expect (opens the storage, reads `localStorage`, adds a listener, takes a lock, starts a timer): no import only for a type, a constant or a small function sets it off in a runtime or at a moment where it fails or does something twice.
- **A8**: Each runtime uses only packages that run there and are meant for it: no build or test tool in any of them.
- **A10**: No code outside the tests imports a test helper. Each helper and each test sits in the folder that the project gives it, and no two folders of helpers hold one for the same job.
- **A64**: Each file and export that no other code imports is needed. A file is named by an HTML page, a configuration or a command. What only its own file uses isn't exported, nor is a function that only its test calls, and what nothing uses goes.

## Packages: adding, raising and removing them

Whether a package's license fits, by the license of the project and how the package is used. Each keeps its notice where it is shipped.

| The package's license                                                                                                            | Project under MIT, ISC, BSD or Apache-2.0 | Project under GPL-3.0 or AGPL-3.0       | Closed project     |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------- | ------------------ |
| MIT, ISC, BSD (2 or 3 clauses), 0BSD, BlueOak-1.0.0, CC0-1.0                                                                     | fits                                      | fits                                    | fits               |
| Apache-2.0                                                                                                                       | fits                                      | fits (with GPL-2.0 alone, it conflicts) | fits               |
| MPL-2.0, LGPL, in what is shipped or served                                                                                      | depends on the use                        | depends on the version                  | depends on the use |
| GPL, AGPL, in what is shipped or served                                                                                          | conflicts                                 | depends on the version                  | conflicts          |
| MPL-2.0, LGPL, GPL, AGPL, CC-BY-4.0, in a tool that the project only runs, and that puts no code of its own into what is shipped | fits                                      | fits                                    | fits               |
| none, or one that limits who may use it or for what (non-commercial, BUSL, SSPL)                                                 | conflicts                                 | conflicts                               | conflicts          |

- **A9**: Every package that the project lists is used: by an import, a command, a configuration file or the CSS. Every package that is imported is listed. Each still meets what A70 and A71 ask of a new one.
- **A70**: A package is added, for what ships or only for the work on it, when it meets all of these, and the pull request gives the reasons. It is maintained and likely to stay so: a release or answered issues within the last year, and not deprecated. Its interface is small, and it brings little that the code won't use. It is modern, and brings no polyfills for old browsers into what ships. It fits the project's stack: it supports what it plugs into at the versions that the project uses, runs in the runtime that will use it, and works with the tools that the project has instead of doing the job of one. The code is simpler or shorter with it than without it.
- **A71**: The license of a package, and of each one that it brings along, doesn't conflict with the project's own, as the table above says. Where that depends on the use or the version, or the table doesn't have the license, it is a question for the maintainer.
- **A72**: A package is added at the newest version that has been out as long as the project lets a new version wait, or for a week when it doesn't say: a version that someone took over is mostly found out in that time. Only a security fix may be newer. The project's own number makes sense: not so short that nobody would have noticed a bad version, such as 0 or 1 day, nor so long that updates in effect never arrive, such as 9999.
  - (GitHub): Where Dependabot raises the packages, `cooldown.default-days` in `.github/dependabot.yml` says how long, for each kind of package by itself.
- **A77**: The project has set what its package manager can do of these two: hold back versions that are too new, also of packages that others bring along, and refuse what comes from git or a URL. What it can't do, nobody has to check by hand for those packages, and that is no finding. A package that the project adds itself waits in either case (A72).

## Where code sits

Every change that adds, moves or takes away a file or a folder, and every function or decision that is added to a file.

- **A11**: What two runtimes need stands once, in the folder that they share: not in each of them, and not in one that the other imports from. Nothing is there that no second runtime needs. A constant may stay beside its fellows, such as one limit among several. What the only entry to some data or to the network offers may stay too, although one runtime uses it: elsewhere it would be a second way in.
- **A65**: A function that reads several fields of what another file holds, or changes it step by step, and uses little of its own file belongs beside that data. One that brings together the data of several files, or only shows it, is right where it is.
- **A14**: Each file sits where the document on the architecture puts it. Directly in a folder are the files of its own job, as its name or that document says. A file that only one other folder imports, and that does nothing of this job, goes to that folder: whoever changes the importing feature wouldn't look here. A group of files with another job has a subfolder when dividing makes the files easier to find and change. To tell the groups apart, say for each file, tests aside, what it is there for.
- **A67**: A group is files of a folder that do one job together: a few words name the job and tell which files belong to it and which don't. A file belongs to the group whose job it does, whoever else uses it. These alone don't make a group: the same kind (all components, all stores), a word that the names share, or one file that imports another. Nor do parts that each do a job of their own for whoever picks them (a button, an icon, a limit, a helper), also when one is built from another.
- **A68**: When the folder's name, or what the document on the architecture says of the folder, fits a group too, who uses it decides: a group that several of the folder's other files use is part of the folder's own job and stays. Any other has a job of its own.
- **A69**: Dividing helps when whoever changes how the group does its job finds the code and the state for it in its files, however much they call others, and whoever changes the folder's other jobs mostly doesn't need them. The code as it stands decides. A past commit speaks against dividing only when one change needed files of the group and others of the folder, not when it renamed or reworded them together.
- **A73**: A group of two or three files normally gets no subfolder even then: they are seen at a glance. The number of files only says where to look: a large folder with one job stays.
- **A74**: A file that does no single group's job stays directly in the folder, unless the document on the architecture gives it a folder of its own. A subfolder that is there already stays when that document or a tool puts it there. Any other goes when only one file is left in it, or when A75 joins it with another. When it holds nothing but one other folder, the inner one goes.
- **A75**: Two folders are one when they share one job: whoever changes it mostly needs the files of both. They stay two when the document on the architecture sets them apart.
- **A15**: A decision that several features ask for is made in one file. Each question that code outside one feature asks, such as whether an entry is empty or the device is signed in, is answered by one function, which all of them call.
- **A18**: Files served as they are (`public/`) are each named by `index.html`, the manifest, the server's configuration or a rule of the browser, and the generated ones match the script that makes them.

## One way in: the network, the storage, the shared helpers

- **A19**: Nothing goes around an entry point, such as the one to the network or the storage, in a way that lint doesn't see.
  - (browsers): Look for `fetch` or `indexedDB` through `window`, `self` or `globalThis`, `navigator.sendBeacon`, `EventSource`, `WebSocket`, the URL of an API in an attribute or the CSS, `location.href =`, `history.go()`, and the same in the Service Worker.
- **A24**: The server reaches its database and its file storage in one way each.
- **A25**: Every answer of the server that isn't a success comes from the shared place for its kind. This holds for every route and middleware, the ones from packages included. One status has one body, written in one place; a second body with the same status means something else.
- **A26**: Where the project names one helper for a job, nothing does that job without it.
- **A23** (browsers): Every access to `localStorage` catches what it may throw: the browser may block storage. One that can't throw at its place needs no `catch`.

## Written twice

Every change that adds code, or a text or a number that the code, a setting, a workflow or the app uses, or changes one that may stand elsewhere too. Across files only; what documents repeat is W42 of `docs`.

- **A27**: No two files hold the same block of code where a change to one has to be made in the other too.
- **A28**: The parts that do the same for two things, such as two kinds of data or two APIs, are alike. Where they differ, the difference is meant; a rule that one has and the other lacks, with no reason given, has drifted.
- **A29**: Each text and number that stands in several files has one meaning in one place, or means something else in each. A name that two sides have to agree on (a header, a path, a tag, a key) comes from one constant.
- **A30**: Where a value has to be written twice because one side can't import it (CSS, HTML, YAML, JSON, SQL, a shell command, a configuration file), a comment on each side names the other, or a test compares them. Look for the width where the layout changes, the brand and theme colors, the paths of the APIs, sizes and durations that both CSS and code know, versions, ports, folders of the output and mode names.
- **A31**: Each limit that both the app and the server enforce (lengths, numbers, bytes, media types, days) is one constant in the folder that they share, and no text shows it as a digit of its own.
- **A32**: Each body that the app and the server exchange has one type, and both sides are checked against it: what the app sends, what the server's schema accepts, what the server returns and what the app reads. Go route by route; one side without the type can change alone. To try it, take a field away from a type, or rename it: the type check stops on both sides, and at each list that names the fields.

## A change, tried out

These ask whether a change that is likely to come tells its author every place it needs, by the type check, lint or a test.

- **A33**: A new field on an entry: add it to the entry's type, then follow it from where it is typed through every place that stores it or passes it on. No place drops it without an error. Follow an entry from before the update as well, in each place that can still hold one. Each gets the field, or whoever reads it can do without.
- **A35**: A new screen: the path, the name, the title, the menu, what is announced and what the screen shows each ask for it.
- **A36**: A new route in the app's API: without its author doing anything, it refuses a device that isn't signed in, and its failures are logged and answered like the others'.
- **A37**: A new operation in the public API: it asks for the same credentials as the others, it can't be left out of the API's description, and the tests notice when the two no longer match.
- **A38**: A new setting: it reaches the build, the deploy and the tests from one place, and a local file of settings that doesn't know it still works.
- **A39**: A new column in the schema of the database without its migration is noticed before a deploy.
- **A40**: One more kind of data beside those that are there: read what would have to be added, and list each place that names the kinds one by one. It is wrong where such a place would go on without an error and leave the new one out.

## Settings and configuration

- **A41**: Each setting is used, and is one that belongs among the settings.
- **A42**: What was set for a deployment is used everywhere: with another value than the default, no code, command or script still reaches for the default.
- **A47**: What differs between development, preview, test and production is only what must, and a comment at each place says why.
- **A49**: The language level and the browsers that the build aims at are not above the versions that the project promises to support.
- **A50**: One version of each tool is named, and whatever else names or needs one fits it. The packages that have to go together do. The tools that no bot raises are at the newest version that has been out as long as the project waits before it takes one.
- **A51**: Which paths belong to the server, and which to the app's own screens, is said the same way by all who decide it.

## The server

- **A52**: Nothing that belongs to one request is kept in a variable outside its handler (a `let`, `Map`, `Set` or array at the top of a file), in the server or in what it imports.

## What was promised

"Since a release" means since each of them, not only the last.

A54 to A56 and A76 come from the chapter "Compatibility" of Zalando's [RESTful API guidelines](https://opensource.zalando.com/restful-api-guidelines/). What A56 says of a parameter left out comes from Google's [AIP-180](https://google.aip.dev/180) and [AIP-158](https://google.aip.dev/158).

- **A54**: Each version of the public API: no operation, parameter, status, field, type or `required` entry is gone since a release, narrower for what is sent, or wider for what comes back.
- **A55**: What was added is safe for a tool written before: no new parameter is required, a list that comes back gains no value in a field that had a closed set, and no answer that was a success is now an error.
- **A56**: What the API's description can't say is unchanged too: the order, the units, the form of a value, when a time changes, what a repeated request does, and what a request gets that leaves a parameter out: the same default, and as many entries.
- **A57**: What the public API shares with the app's API can't change its promise unnoticed. When what decides what it accepts or returns changes as the app might need (a limit, a type, a field that comes back, an answer to an error), the API's description or a test of the public API stops it.
- **A58**: The API's description names every answer that the public API can give, also those from the middleware and from the server's entry: for each path and method, the malformed, the unauthorized, the missing and the failing request.
- **A76**: The public API refuses a query parameter or a body field that it doesn't know, as it refuses a wrong value. Ignored, a mistyped name does something else than was meant, without a word, and the name can't get a meaning later without changing what old requests do. Where a release ignores it already and A55 forbids the change, it stays so until a new version, and is no finding.
- **A61**: A lock or a channel has a new name exactly when its meaning or message format is new: compare what goes through each channel at the tag and now. Any other name on a device is unchanged.
- **A63**: Other names that something already stored or installed relies on are the same since a release.
  - (PWA, Service Worker): Look at the manifest's `id` and the address of the Service Worker.
