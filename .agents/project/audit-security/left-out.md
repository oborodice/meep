# Requirements left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-security/left-out.md), by its headings and one of its own. A failure costs one person's notes at most. What a self-hoster does is in INSTALL.md. A second user or an outgoing request would change much of this.

## Whole chapters

- **V9 Self-contained tokens**: the device token and `API_TOKEN` are random values that say nothing themselves.
- **V10 OAuth and OIDC**: nobody signs in through another service, or to another service through Meep.
- **V17 WebRTC**: not used.

## Whole sections

- **4.3 GraphQL, 4.4 WebSocket**: not used.
- **6.5 Multi-factor in general, 6.6 Out-of-band codes**: there is no second factor; 6.3.3 asks about that.
- **6.8 Identity providers, 7.6 Federated sessions**: there are none.
- **8.4 Several tenants**: each Meep has one user and its own Worker, D1 and R2.
- **11.3 Encryption, 11.6 Public keys**: the code encrypts and signs nothing itself.

## Single requirements

- **1.2.6, 1.2.7, 1.2.8, 1.3.8, 1.3.9, 1.3.11, 1.5.1**: no LDAP, XPath, LaTeX, JNDI, memcache, mail or XML.
- **1.2.9**: no regular expression is built from input.
- **1.3.1, 1.3.5, 1.3.7**: memos are plain text; no HTML, Markdown or template comes from a user.
- **1.4.1, 1.4.3**: the one WebAssembly module is given only pixels that the browser has decoded.
- **2.3.1**: no process has steps that someone gains by skipping.
- **3.7.1**: the build targets current browsers, without plug-ins.
- **3.7.2**: the app never redirects.
- **5.2.3**: no archive is unpacked.
- **5.4.2**: no response carries a file name.
- **5.4.3**: only the owner uploads, and every image is redrawn.
- **6.1.2, 6.2.11**: a written list of forbidden words makes sense for many users; 6.2.1 asks about weak and expected passphrases.
- **6.2.3, 7.5.1**: the secrets are changed by deploying, which takes the Cloudflare account, not in the app.
- **6.2.10**: nothing asks for a new passphrase from time to time.
- **6.4.1, 6.4.2, 6.4.4**: no passphrase is handed out, there are no hints, and there is no second factor to lose.
- **7.1.3**: there is no single sign-on.
- **7.4.2**: there are no accounts to disable.
- **11.2.2**: the one algorithm is in one place, and changing it signs the devices out, nothing worse.
- **11.4.4**: no key is made from the passphrase.
- **15.3.2**: the Worker calls no outside address; 1.3.6 watches that.
