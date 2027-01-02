# What the criteria leave out: Meep

What was left out here beyond [What the criteria leave out](../../skills/audit-performance/left-out.md) and [the stack's page](../../stacks/stack-svelte-cloudflare/parts/audit-performance/left-out.md), and why.

- **Real users' numbers**: a Meep has one user and sends nothing about them anywhere.
- **Server rendering, streaming HTML, prerendering, critical CSS**: the app opens from the Service Worker, and its data is on the device. Only the first visit would gain.
- **`preconnect`, CDNs, HTTP/2 and Brotli**: everything comes from one origin, and Cloudflare decides how it is sent.
- **Third-party scripts and web fonts**: there are none. One that is added needs items on what it holds up.
- **Video and audio**: Meep keeps only pictures.
- **Load tests with many users**: one person uses a Meep.
- **Searching**: Meep has no search. One that reads every memo needs an item in part 2.
