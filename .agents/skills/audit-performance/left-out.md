# What the checklist leaves out

What web.dev, Lighthouse, Svelte's and Cloudflare's guides ask for and this checklist doesn't, with the reason. When the reason no longer holds, say so in the report.

- **Lighthouse's score**: one number of several that change from run to run, for a first visit only. The values behind it that matter here are measured in part 1.
- **Real users' numbers (the 75th percentile, `web-vitals`, analytics)**: a Meep has one user and sends nothing about them anywhere. The limits are applied to the median on a slowed computer instead.
- **Server rendering, streaming HTML, prerendering, critical CSS**: the app opens from the Service Worker, and its data is on the device. Only the first visit would gain.
- **`preconnect`, CDNs, HTTP/2 and Brotli**: everything comes from one origin, and Cloudflare decides how it is sent.
- **The time to the server, cold starts, where D1 is and Smart Placement**: they can't be measured without a deployed Meep. What the app does so that nobody waits for them is in parts 1 and 5.
- **`content-visibility` and drawing only the visible cards**, as rules: they are ways to fix a finding of part 2, not a goal.
- **Third-party scripts and web fonts**: there are none. One that is added needs items on what it holds up.
- **Video and audio**: Meep keeps only pictures.
- **Load tests with many users**: one person uses a Meep. What a stranger can use up belongs to `audit-security`.
- **Searching**: Meep has no search. One that reads every memo needs an item in part 2.
- **How fast the tests, the build and CI are**: it hurts nobody who uses a Meep. Slow tests belong to `audit-tests`.
- **Battery as a number**: a script can't measure it. What uses it, requests and timers, is counted in part 4.
