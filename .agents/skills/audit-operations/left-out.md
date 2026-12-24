# What the checklist leaves out

What books and Cloudflare's guides ask of a running service and this checklist doesn't, with the reason. When the reason no longer holds, say so in the report.

- **Availability targets, on-call, incident reports**: one person uses a Meep and hosts it. The app works offline while the server is down.
- **Alerts and outside monitoring**: Meep sends nothing to another service, and the free plan's own notices are the owner's to set. Whether a failure can be found at all is in part 5.
- **Staging and gradual deployments**: an owner deploys releases, for one user. What stands in for them is the rehearsal here and the tests before a release.
- **Deploying from CI**: INSTALL.md describes only the owner's own machine. A workflow that deploys would need items for its token and for two deploys at once.
- **Paid plans**: Meep is built for the free one ([Platform](../../../docs/ARCHITECTURE.md#platform)). No paid limit is lower than the free one.
- **Custom domains, several regions, read replicas**: nothing in Meep sets them up.
- **Load tests**: one owner makes no load, and what a stranger can use up belongs to `audit-security`.
- **Whether Cloudflare keeps its promises**, such as that Time Travel restores what it says: it can't be shown from here.
- **Licenses of the tools** that build and test Meep and aren't in the output: nobody gets a copy of them from a Meep.
- **The API reference's own page on GitHub Pages**: self-hosters don't run it.
