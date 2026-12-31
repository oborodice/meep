# Requirements left out

What [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en) asks at levels 1 and 2 that isn't in the criteria ([general](../../criteria/security.md), [stack](../../criteria/stack/security.md) and [project](../../criteria/project/security.md)), and why. Level 3 is left out as a whole: it is for systems whose failure costs far more than one person's notes.

An item is in the criteria when the code or configuration in this repository, or what INSTALL.md has a self-hoster do, can meet or break it today.

## Whole chapters

- **V9 Self-contained tokens**: the device token and `API_TOKEN` are random values that say nothing themselves.
- **V10 OAuth and OIDC**: nobody signs in through another service, or to another service through Meep.
- **V17 WebRTC**: not used.

## Whole sections

- **2.1 Validation documentation, 5.1 File documentation, 8.1 Authorization documentation, 11.1 Cryptographic inventory, 13.1 Configuration documentation, 14.1 Data protection documentation, 16.1 Logging documentation**: papers for a team or an assessor. Here the code and its comments hold the rules, and the criteria ask whether they work. Where a self-hoster has to know something, the item is kept: 6.1.1, 6.1.3, 7.1.1, 7.1.2, 15.1.1.
- **4.2 HTTP message structure**: Cloudflare reads the HTTP messages before the Worker does.
- **4.3 GraphQL, 4.4 WebSocket**: not used.
- **6.5 Multi-factor in general, 6.6 Out-of-band codes**: there is no second factor; 6.3.3 asks about that.
- **6.8 Identity providers, 7.6 Federated sessions**: there are none.
- **8.4 Several tenants**: each Meep has one user and its own Worker, D1 and R2.
- **11.3 Encryption, 11.6 Public keys**: the code encrypts and signs nothing itself.
- **12.1 TLS versions, 12.3 Connections between services**: Cloudflare decides both; D1 and R2 are bindings, not addresses.

## Single requirements

- **1.2.6, 1.2.7, 1.2.8, 1.3.8, 1.3.9, 1.3.11, 1.5.1**: no LDAP, XPath, LaTeX, JNDI, memcache, mail or XML.
- **1.2.9**: no regular expression is built from input.
- **1.3.1, 1.3.5, 1.3.7**: memos are plain text; no HTML, Markdown or template comes from a user.
- **1.3.3**: general; each place where text could do harm has an item of its own.
- **1.4.1, 1.4.3**: JavaScript manages the memory, and the one WebAssembly module is given only pixels that the browser has decoded.
- **2.3.1**: no process has steps that someone gains by skipping.
- **3.5.4**: Cloudflare gives each Worker a hostname of its own.
- **3.7.1**: the build targets current browsers, without plug-ins.
- **3.7.2**: the app never redirects.
- **5.2.3**: no archive is unpacked.
- **5.3.1**: R2 stores files and runs nothing.
- **5.4.2**: no response carries a file name.
- **5.4.3**: only the owner uploads, and every image is redrawn.
- **6.1.2, 6.2.11**: a list of forbidden words makes sense for many users; 6.2.1 asks about weak passphrases.
- **6.2.3, 7.5.1**: the secrets are changed by deploying, which takes the Cloudflare account, not in the app.
- **6.2.10**: nothing asks for a new passphrase from time to time.
- **6.4.1, 6.4.2, 6.4.4**: no passphrase is handed out, there are no hints, and there is no second factor to lose.
- **7.1.3**: there is no single sign-on.
- **7.4.2**: there are no accounts to disable.
- **11.2.2**: the one algorithm is in one place, and changing it signs the devices out, nothing worse.
- **11.4.4**: no key is made from the passphrase.
- **12.2.2**: Cloudflare provides the certificate.
- **13.2.1, 13.2.2**: the Worker reaches D1 and R2 through bindings that Cloudflare grants, without a login of its own.
- **13.4.3, 13.4.4**: Cloudflare serves the files; it lists no folders and answers no `TRACE`.
- **15.1.3**: a paper too; 2.4.1 and 15.2.2 ask what costs much.
- **15.3.2**: the Worker calls no outside address; 1.3.6 watches that.
- **16.2.2, 16.2.3, 16.2.4, 16.4.2, 16.4.3**: Cloudflare stores the logs, stamps the time and controls who reads them.
