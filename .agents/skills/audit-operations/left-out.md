# What the criteria leave out

First read `.agents/project/audit-operations/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What books and Cloudflare's guides ask of a running service and these criteria don't, with the reason. When the reason no longer holds, say so in the report.

- **Availability targets, on-call, incident reports, staging, gradual deployments, deploying from CI, paid plans, custom domains, several regions, read replicas**: the criteria are about an app that its owner deploys from their own machine to a platform, for few people. One that is run in another way needs items of its own among the project's criteria.
- **Alerts and outside monitoring**: they are the owner's to set. Whether a failure can be found at all is in part 5.
- **Load tests**: few people make no load, and what a stranger can use up belongs to `audit-security`.
- **Whether Cloudflare keeps its promises**, such as that Time Travel restores what it says: it can't be shown from here.
- **Licenses of the tools** that build and test the app and aren't in the output: nobody gets a copy of them from a deployed app.
