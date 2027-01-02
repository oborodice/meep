# Architecture: with the tools of this stack

What the guides on these tools hold that isn't in the criteria, and why. A name such as `bugs` is a viewpoint of the criteria.

## Workers best practices

As of 2026-12-17.

- **Workers Logs**: `operations` (K75, K77).
- **Source maps**: Cloudflare's Vite plugin makes them for the Worker by default since 1.64.0 (at 2.2.3 only while `observability` is on, which K75 of `operations` asks for), and the deploy uploads them. That none is served is 13.4.1 of `security`.
- **Secrets, Web Crypto and capped bodies**: `security` (13.3.1, 7.2.1, 11.2.1, 5.2.1). **Streaming**: `performance` (P81).
- **Static assets, bindings instead of REST APIs**: A24 and A51 look at how they are used.
- **`waitUntil` for work after the response**: A53 looks at promises that nobody waits for.
- **Testing in the Workers runtime**: `tests`.
