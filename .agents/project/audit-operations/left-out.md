# What the criteria leave out: Meep

What was left out here beyond [What the criteria leave out](../../skills/audit-operations/left-out.md), and why.

- **Availability targets, on-call, incident reports**: one person uses a Meep and hosts it. The app works offline while the server is down.
- **Alerts and outside monitoring**: Meep sends nothing to another service, and the free plan's own notices are the owner's to set.
- **Staging and gradual deployments**: an owner deploys releases, for one user. What stands in for them is the rehearsal here and the tests before a release.
- **Deploying from CI**: INSTALL.md describes only the owner's own machine. A workflow that deploys would need items for its token and for two deploys at once.
- **Paid plans**: Meep is built for the free one ([Platform](../../../docs/ARCHITECTURE.md#platform)). No paid limit is lower than the free one.
- **Custom domains, several regions, read replicas**: nothing in Meep sets them up.
- **Load tests**: one owner makes no load.
- **The API reference's own page on GitHub Pages**: self-hosters don't run it.
