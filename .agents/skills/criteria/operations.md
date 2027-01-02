# Operations

Each item names what is right. The numbers are these criteria's own. The owner is whoever deploys the app and runs it, on an account at a platform, and the documentation is what they are given to follow. Their own files, in the clone that they deploy from, hold their settings and the secrets. The plan is the platform's plan that the app is built for, and the large data what one owner has after years of use.

## Part 1: the first deploy

- **K1**: From an empty account, a single run of the command that deploys ends with the app deployed, every migration applied and exit code 0.
- **K2**: Each command that the deploy runs, made to fail: the deploy stops there, exits with an error, and the last lines name the command. Nothing after it ran.
- **K3**: Each of them, made to do its work and look failed or, where something real could cause that, to do nothing and look fine, and each question answered with No: the deploy never ends with 0 while the app and its tables don't fit together.
- **K4**: After every stop in K2 and K3, the same command run again finishes the job. A half-made app (deployed without tables, a database without an app) needs no step that the output or the documentation doesn't give.
- **K5**: While a first deploy is half done, the app that is already reachable stores nothing that is lost later, and what it shows leads the owner back to the deploy.
- **K6**: No file with the secrets, one of them not in it, an empty one, or one that wouldn't arrive at the server as written: the owner is told before anything on the account changes.
- **K8**: The app's name on the account set to a value that the platform doesn't accept as the name of what the deploy makes: refused before anything is made, or by an error that names the setting.
- **K9**: Two copies of the app on one account, one name being part of the other (`notes`, `notes-work`): each deploy finds its own database, whatever the order and however many databases the account has.
- **K10**: A server, database or file storage that isn't the app's is already on the account under a name that the deploy uses: say what the deploy does to it, and whether the owner is told before.
- **K11**: A mistake in the owner's settings (a wrong name, a wrong type) stops the build with a message that names the file. It never falls back to the defaults, since those may be the names of another copy of the app.
- **K12**: Every tool that the deploy needs on the owner's machine is installed by the steps before it, at the version that the release names. A wrong version of what runs the scripts is refused, not run into later.
- **K13**: What the deploy makes on the account and leaves to the owner is what the configuration in the repository declares, and nothing in it depends on a setting made by hand on the account.

## Part 2: updates

- **K21**: From each release that has the command that updates, this command ends with the new release checked out, deployed and migrated, also when it skips releases in between.
- **K22**: Each command that the update runs, made to go wrong as in K2 and K3: the message says truthfully which release is checked out and which one is deployed.
- **K23**: After each stop in K22, doing what the message says, and only that, finishes the update. Stopping by Ctrl-C or a closed terminal between two commands leaves the same states; see what the owner has been shown by then.
- **K24**: The update refuses before it changes anything when it can't go on: local changes, a tag that doesn't exist, a missing tool, no network.
- **K25**: The owner's files survive every way an update can end, and the new release reads them as the old one did. A new required secret or setting stops the deploy by its name before anything on the account changes.
- **K26**: Between the migrations and the deploy, and after a deploy that failed, the old version of the server works on the new tables: write, edit, trash, sync, and the daily jobs. The new version then works on what the old one wrote in that time, such as rows without a value in the new columns.
- **K27**: Going back to the release before is possible, or the owner is told in the release notes that it isn't: the command that updates, given the older release, then the old app on devices that had the new one. Look also at the way back that the platform offers.
- **K28**: A migration that fails halfway, by a wrong statement or by a limit: what the database keeps of it, whether running the update again goes on or gets stuck, and whether the app works until then.
- **K29**: The migrations since the last release finish within the database's limits on the large data, and entries sent meanwhile aren't lost.
- **K30**: Two deploys at once, or an update started again while one still runs, don't apply a migration twice or leave an older version deployed without a word. Nor does a single deploy from a clone at an older release than the deployed one, such as on a second computer, put that release back without a word.
- **K31**: A device that was offline during several releases comes back with unsent changes: it reaches the new version by itself or by the button, and the owner needs no step that the release notes don't give.
- **K32**: An outside tool that uses the app's API gets correct answers or a retryable error throughout an update, never wrong data.
- **K33**: What an update needs beyond the command (a changed default, a renamed file, a new name on the account) is known before the release: the change that brings it says so in its pull request, or wherever else the release notes are taken from.

## Part 3: the daily jobs

- **K41**: The trigger is part of what is deployed, and runs the jobs of the version that is deployed.
- **K42**: On the large data, one run stays within the plan's limits for a scheduled run.
- **K43**: When there is more to do than one run manages, what is done stays done and the next run goes on. A run that always starts with the same work and always stops at the same place never finishes.
- **K44**: Each step of the jobs made to fail: the others still run, nothing is deleted on the strength of an answer that didn't come or came in part, and the run counts as failed.
- **K45**: Days without a run (the plan's limit reached, the platform failing, a broken release): the next run catches up. Nothing waits for a run on one particular day.
- **K46**: A run that has nothing to do, comes late or twice, or goes on while an owner restores an entry or deploys deletes nothing that is still wanted.
- **K47**: Everything that expires or is replaced is removed by some job or request. List what each table and the file storage gain in normal use, and what takes it away again.
- **K49**: When the jobs have failed for weeks, the owner can find out before a limit is reached: say where it shows, and whether the documentation leads there.

## Part 4: the plan's limits

How much a query reads and how to make it cheaper belongs to `audit-performance`; these items ask whether the owner runs into a limit, and what happens then.

- **K51**: [audit: needs the plan's limits and a day's use] Every limit of the plan that the app can meet has a place in the code or a reason.
- **K52**: [audit: needs the plan's limits and a day's use] A normal day on the large data stays within the plan's daily limits.
- **K53**: [audit: needs the plan's limits and a day's use] An unusual day stays within them too, or the owner is told what to expect: a new device signing in, every device after a cleared browser, a thousand entries deleted, a hundred images added.
- **K54**: The longest request that the app can send (the longest entry, the most images, the most groups) stays within the database's sizes for a row, a statement and its parameters, and within the request size.
- **K55**: [audit: needs the plan's limits and a day's use] Storage: what the database and the file storage hold for each entry and image, rows that are kept after deleting included, and after how many years of such use a limit comes.
- **K56**: The database full: what a write answers, that the device keeps the change and says so, and that deleting makes room again. Deleting must not need a write that is refused too.
- **K57**: The day's requests used up: the platform answers in the server's place, with its own page or status. The app takes no such answer for a success, a sign-out or a refusal that drops a change.
- **K58**: The daily limit of the database or the file storage reached: the same for the errors that they then throw, for reads, writes, images and signing in.
- **K59**: After a limit is lifted, everything that waited is sent without the owner doing something, and the waiting devices don't use up the new day at once by retrying.
- **K60**: What the app tells the owner in K56 to K58 is true, and the owner has a way to learn which limit it was.
- **K61**: [audit: needs the plan's limits and a day's use] What an account shares between everything on it: a second copy of the app or another project on the account fits, or the documentation says what is shared.
- **K63**: [audit: needs the platform's pages of today] Everything that the app uses is part of the plan today, and nothing it uses has a date for its end on the platform's pages.

## Part 5: what the logs show

What the logs must not hold, and whether an attack shows in them, belongs to `audit-security`.

- **K71**: Each kind of failure on the server (the database failing, the file storage failing, a secret missing, a bug that throws, a refused input) leaves a line, and someone who has only the log can tell from it which part failed and at which request.
- **K72**: A failed run of the daily jobs shows as failed, and the log says which step failed and why, also when two did.
- **K73**: What goes wrong without an exception is there too: a job that skipped something, a request that was refused on purpose.
- **K74**: Normal use logs nothing as an error, so that an error stands out.
- **K75**: The logs are switched on by the configuration that is deployed, for requests and for scheduled runs, with no sampling that would lose the one line that counts.
- **K76**: The lines are short enough for the limit on one request's logs, and few enough for the plan's daily amount, also while a device retries all day.
- **K77**: The owner can read the logs of requests and of scheduled runs, as they happen and from yesterday. The documentation leads to both, and the platform keeps them long enough on the plan.
- **K79**: What fails on a device and never reaches the server can be told to someone: the app says that something is wrong, and the browser's console names it.
- **K80**: From what is logged, the owner can tell which release wrote it, or find out in another way which release is deployed.

## Part 6: getting data back

In each case, what comes back does so by steps that the owner finds in the documentation, and what is lost for good is named there.

- **K91**: [audit: needs a database set back and several devices] The database set back to an earlier time, with devices that have synced since: entries written, changed and deleted after that time, on the server and on each device, right after the next sync.
- **K92**: The same devices a day of use later, and two that were closed during the restore, one last open before the point it went back to and one after: every new change on one reaches the others, or the steps for the owner see to it.
- **K93**: Images after setting the database back: entries that come back, such as those that a wrong `DELETE` had removed, name images that a daily job may have deleted since. Compare how far back the database can be set on the plan with how long an image without an entry is kept.
- **K94**: Images that the restored database doesn't know: they aren't deleted while a device could still bring their entry back.
- **K95**: The database deleted or made anew: the steps in the documentation, followed to the letter on every device, end with devices that sync, and lose nothing that they don't name.
- **K96**: [audit: needs the storage emptied and several devices] The file storage lost or emptied: which images come back from devices by themselves, and what the others show.
- **K97**: The server deleted while the database and the file storage remain: a deploy finds them again, with all data, and the daily trigger too.
- **K98**: The clone lost, with the owner's files in it: the owner can set up a new one for the same app. What must be known (the app's name on the account, the release that is deployed) can be looked up on the account, and new secrets keep the devices signed in or the owner is told.
- **K99**: The app's name on the account changed by mistake and deployed: the old data is untouched, and setting the name back brings it back.
- **K100**: An entry, a group or everything deleted by mistake: within what time and by which step it comes back, for the trash, for a permanent deletion and for a tool that emptied the list through the app's API.
- **K101**: The only copy of an entry: list every moment at which one place alone holds it (a device before it has sent, the server after devices signed out), and whether the owner is told before that place is cleared.
- **K102**: Before a step that can't be undone (a restore, a deploy with migrations, a query that deletes), the owner has a point to come back to that lies within the time the plan keeps.
- **K103**: Damage that is noticed only after the time for which the platform can set the database back: the documentation says how to take a copy that lasts longer, how to get the data back from it and what it lacks, such as the images. Or it says plainly that nothing older comes back.

## Part 7: releases

One asks of every change to the app that it can be released as it is.

- **K111**: For each release, the tag and every file that names the version agree, the tag is on `main`, and there is a published release for it.
- **K112**: The documentation at each tag, and on `main` today, checks out a release that exists. On `main` it is the latest one.
- **K113**: The steps of a release in their order, stopped after each one: no moment leaves owners with a release that they are sent to but can't install, or a published one that doesn't work.
- **K114**: [audit: needs every release; the project's steps for a release ask it too] The notes of each release say what an owner has to do or know beyond the command, each step of K33 included.
- **K115**: The version number tells what kind of release it is, by the rule that the project states.
- **K116**: [audit: needs every release; the project's steps for a release ask it too] What a release was tested with is what an owner installs: the lockfile and the tools at the tag still install today.
- **K117**: The documentation names a way to learn that there is a new release, or that the one an owner runs has a serious fault. When a release is taken back, an owner who already has it learns that too.
- **K118**: What is on `main` and not released yet can be released: nothing half done, and nothing that only works together with a change still to come.

## Part 8: license notices

From the license texts of the packages, which ask that their notice goes along with each copy. A deployed app hands copies to the browsers that open it.

- **K121**: Every package whose code or CSS is in the files that browsers download has its section in the file of notices, in the build that the deploy makes.
- **K122**: Each of those sections has the copyright line and the full text that its license asks for. For one without a text, look in the package and its repository for what it ships.
- **K123**: What is in the output without being a package of its own is covered too: code compiled into WebAssembly, code copied into another package, fonts, icons and images in `public/` and `src/`.
- **K124**: A `NOTICE` file that an Apache-2.0 package ships goes along with its license.
- **K125**: No license in the output asks for more than a notice (the source on request, the same license for the app), and none is missing or unknown.
- **K126**: The file of notices can be opened in the deployed app, also with a Service Worker installed, and the text shown is that of the deployed release.
- **K127**: The project's own `LICENSE` fits README.md and the file that describes the package, such as `package.json` or `pyproject.toml`, and what was taken from elsewhere into this repository names its source and license.
