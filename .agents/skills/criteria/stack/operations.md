# Operations: with the tools in round brackets

The platform is Cloudflare: the server is a Worker, the database D1, and the file storage an R2 bucket. The tools that a deploy needs are Node.js, which runs the scripts, npm and `cf`; mise installs Node.js.

## Part 1: the first deploy

- **K8** (Cloudflare): The names are those of a Worker, a database and a bucket. Try capitals, an underscore and one that is too long.
- **K13** (Cloudflare): That is the Worker, the database, the bucket, the daily trigger and the secrets, as `cloudflare.config.ts` declares them. The next deploy would undo a setting made in the dashboard.

## Part 2: updates

- **K24** (mise): The missing tool is mise.
- **K27** (Cloudflare): The platform's way back is an earlier version of the Worker, which leaves D1 as it is.
- **K29** (D1): The limits are those on the time for a query, the rows written in a day, and storage.

## Part 3: the daily jobs

- **K41** (Cloudflare): The build's `worker.config.json` lists the trigger.
- **K42** (Cloudflare): The limits are those on queries, subrequests, time, memory, and the size of one statement and of a batch.
- **K49** (Cloudflare): Look also at the dashboard's Cron Events.

## Part 4: the plan's limits

From Cloudflare's own pages.

- **K52** (Cloudflare): The limits are those on requests, rows read and written, and R2 operations.
- **K61** (Cloudflare): An account shares its triggers, databases, requests and storage.
- **K62** (Workers): [audit: needs the plan's limits and a day's use] The Worker and its files stay within the limits for size, number of files and startup time, with room for growth.

## Part 5: what the logs show

- **K78** (Cloudflare): The tool is `cf`, and `--help` shows its flags.

## Part 7: releases

- **K111** (npm): The files are `package.json` and `package-lock.json`.
