# What the criteria leave out

First read `.agents/project/audit-performance/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What web.dev, Lighthouse, Svelte's and Cloudflare's guides ask for and these criteria don't, with the reason. When the reason no longer holds, say so in the report.

- **Lighthouse's score**: one number of several that change from run to run, for a first visit only. The values behind it that matter here are measured in part 1.
- **Real users' numbers (the 75th percentile, `web-vitals`, analytics)**: an audit can't make them. The limits are applied to the median on a slowed computer instead.
- **The time to the server, cold starts, where D1 is and Smart Placement**: they can't be measured without a deployed app. What the app does so that nobody waits for them is in parts 1 and 5.
- **`content-visibility` and drawing only the visible cards**, as rules: they are ways to fix a finding of part 2, not a goal.
- **Load tests with many users**: the criteria ask what one person waits for. What a stranger can use up belongs to `audit-security`.
- **How fast the tests, the build and CI are**: it hurts nobody who uses the app. Slow tests belong to `audit-tests`.
- **Server rendering, `preconnect`, CDNs, third-party scripts, web fonts, video, audio, searching**: the criteria are about an app whose data is on the device and whose files come from one origin. One that has any of these needs items of its own among the project's criteria.
- **Battery as a number**: a script can't measure it. What uses it, requests and timers, is counted in part 4.
- **Long tasks over 50 ms**: web.dev's number shows where to look. What someone notices is the wait for an answer, so the limit is that of INP, 200 ms.
- **`srcset` and several formats of one image**: the criteria are about an app that makes its images itself, in the sizes that it shows (P43). Which format is the project's choice.
- **`PRAGMA optimize` after a new index**, which D1's page on indexes asks for: P76 looks at the plan of each query instead. An app with many indexes, among which the database has to choose, needs it.
