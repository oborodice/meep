# What the criteria leave out

First read `.agents/project/audit-operations/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the guides under [The references](SKILL.md#the-references) ask of a running service and these criteria don't, with the reason. When the reason no longer holds, say so in the report.

## Running a service for many people

The criteria are about an app that its owner deploys from their own machine to a platform, for few people. One that is run in another way needs items of its own among the project's criteria.

- **Availability targets, on-call, incident reports, a launch team, staging, gradual deployments, feature flags, deploying from CI, paid plans, custom domains, several regions, read replicas**: for the reason above.
- **Load tests, spare capacity, requests sorted by how fast they must be, a random delay before a retry**: few people make no load, and what a stranger can use up belongs to `audit-security`.
- **Alerts and outside monitoring**: they are the owner's to set. Cloudflare's Issues would collect failures and announce them, but on 2027-01-02 it was an open beta without a known price. When it has left the beta, look again, and hold what it records against 16.2.5 of `audit-security`. Whether a failure can be found at all is in part 5.

## Google's SRE book

Chapters 26 and 27, compared on 2027-01-02.

- **Load balancers, DNS, copies in several places**: the platform's.
- **A branch for each release**: a tag on `main` does the same here (K111).
- **Floods of requests**: `audit-security` (2.4.1). **Bad input**: its items under "What a request may do". **Requests that never get an answer**: the project's own viewpoint for lost requests, if it has one.
- **Keeping what was deleted for good**: 14.2.4 of `audit-security` wants it gone.
- **Several tiers of backups**: for other amounts of data. One copy that lasts longer is K103.
- **Regular checks of the stored data**: the chapter itself says that most small teams can't afford them.
- **An alert, or a stop, when a job deletes far more than usual**: K44 forbids deleting on an answer that came in part, and K93 and K100 look at the time in which things come back.

## Cloudflare's pages

- **Source maps**: the [audit for architecture](../audit-architecture/left-out.md#workers-best-practices) says why.
- **Logs as JSON, traces**: K71 to K80 ask what can be told from the logs, not in which form.
- **A page that is open during an update**: the project's own viewpoint for versions at work together, if it has one.
- **Whether Cloudflare keeps its promises**, such as that Time Travel restores what it says: it can't be shown from here.

## License texts

- **A note in each file that was changed** (Apache-2.0): packages are used as they come. What was copied into the repository is K127.
- **Licenses of the tools** that build and test the app and aren't in the output: nobody gets a copy of them from a deployed app.
