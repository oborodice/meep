# Requirements left out

First read `.agents/project/audit-security/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en) asks at levels 1 and 2 that isn't in the criteria ([general](../criteria/security.md) and [stack](../criteria/stack/security.md)), and why. Level 3 is left out as a whole: it is for systems whose failure costs far more than that of an app for one person.

An item is in the criteria when the code or configuration in the repository, or what the instructions have someone who runs a copy do, can meet or break it. The items were chosen for an app with one user, who signs in with a password, on Cloudflare. So a project reads in the source what it has or does beyond that:

- **On another platform**: the entries below whose reason is Cloudflare.
- **Several users, or signing in another way**: V9, V10, 6.1.2, 6.2.3, 6.2.10, 6.2.11, 6.4.1, 6.4.2, 6.4.4, 6.5, 6.6, 6.8, 7.1.3, 7.4.2, 7.5.1, 7.6, 8.4, 11.2.2 and 11.4.4.
- **Encryption of its own, GraphQL, WebSocket or WebRTC**: 11.3, 11.6, 4.3, 4.4 and V17.
- **Markup, templates, archives or file names from users, or a regular expression or a query for LDAP, XPath, mail, XML and the like built from input**: 1.2.6 to 1.2.9, 1.3.1, 1.3.5, 1.3.7 to 1.3.9, 1.3.11, 1.5.1, 5.2.3, 5.4.2 and 5.4.3.
- **WebAssembly, processes with several steps, old browsers, redirects or requests to outside addresses**: 1.4.1, 1.4.3, 2.3.1, 3.7.1, 3.7.2 and 15.3.2.

## Whole sections

- **2.1 Validation documentation, 5.1 File documentation, 8.1 Authorization documentation, 11.1 Cryptographic inventory, 13.1 Configuration documentation, 14.1 Data protection documentation, 16.1 Logging documentation**: papers for a team or an assessor. The code and its comments hold the rules, and the criteria ask whether they work. Where someone who runs a copy has to know something, the item is kept: 6.1.1, 6.1.3, 7.1.1, 7.1.2, 15.1.1.
- **4.2 HTTP message structure**: Cloudflare reads the HTTP messages before the Worker does.
- **12.1 TLS versions, 12.3 Connections between services**: Cloudflare decides both; D1 and R2 are bindings, not addresses.

## Single requirements

- **1.3.3**: general; each place where text could do harm has an item of its own.
- **1.4.1, 1.4.3**: JavaScript manages the memory.
- **3.5.4**: Cloudflare gives each Worker a hostname of its own.
- **5.3.1**: R2 stores files and runs nothing.
- **12.2.2**: Cloudflare provides the certificate.
- **13.2.1, 13.2.2**: a Worker reaches D1 and R2 through bindings that Cloudflare grants, without a login of its own.
- **13.4.3, 13.4.4**: Cloudflare serves the files; it lists no folders and answers no `TRACE`.
- **15.1.3**: a paper too; 2.4.1 and 15.2.2 ask what costs much.
- **16.2.2, 16.2.3, 16.2.4, 16.4.2, 16.4.3**: Cloudflare stores the logs, stamps the time and controls who reads them.
