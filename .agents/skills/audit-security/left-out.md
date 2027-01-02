# Requirements left out

First read `.agents/project/audit-security/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en) asks at levels 1 and 2 that isn't in the criteria ([general](../criteria/security.md) and [stack](../criteria/stack/security.md)), and why. Level 3 isn't taken as a whole: [The references](SKILL.md#the-references) say why, and which items ask something of it. What was left out of GitHub's guide is at the [end](#githubs-secure-use-reference).

An item is in the criteria when the code or configuration in the repository, or what the instructions have someone who runs a copy do, can meet or break it. The items were chosen for an app with one user, who signs in with a password, on Cloudflare. So a project reads in the source what it has or does beyond that:

- **On another platform**: the entries below whose reason is Cloudflare.
- **Several users, or signing in another way**: V9, V10, 6.1.2, 6.2.3, 6.2.10, 6.2.11, 6.4.1, 6.4.2, 6.4.4, 6.5, 6.6, 6.8, 7.1.3, 7.4.2, 7.5.1, 7.6, 8.4, 11.2.2 and 11.4.4. Of 6.2.11, 6.2.1 asks that expected passwords are refused or warned about, without a written list.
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
- **3.4.1**, its part on subdomains: the domain can hold sites of the same owner that aren't the app, and browsers would then open those only over HTTPS for a year.
- **3.5.4**: Cloudflare gives each Worker a hostname of its own.
- **5.3.1**: R2 stores files and runs nothing.
- **12.2.2**: Cloudflare provides the certificate.
- **13.2.1, 13.2.2**: a Worker reaches D1 and R2 through bindings that Cloudflare grants, without a login of its own.
- **13.4.3, 13.4.4**: Cloudflare serves the files; it lists no folders and answers no `TRACE`.
- **15.1.3**: a paper too; 2.4.1 and 15.2.2 ask what costs much.
- **16.2.2, 16.2.3, 16.2.4, 16.4.2, 16.4.3**: Cloudflare stores the logs, stamps the time and controls who reads them.

## GitHub's secure use reference

The [reference](https://docs.github.com/en/actions/reference/security/secure-use) is taken up by M9 (code from strangers), M10 (the token), M11 (values in scripts), M12 (Actions), M13 (Dependabot's updates) and M14 (the settings). Left out:

- **Secrets of one's own in workflows** (masking, rotating, a review before they are used): 13.3.1 keeps the app's secrets out of CI. A project that needs one there reads that part.
- **Code scanning and Scorecards as tools**: M9 to M12 ask for what they look for. Which tool helps with it is the project's choice.
- **Reading an Action's source code**: what runs is mostly built code, and new in each release. M10 and M12 limit what a bad one can reach and how it gets in.
- **Code owners**: that file of GitHub names who has to approve a change to the workflows. M13 asks what reaches `main` without a person looking, whatever stops it.
- **Reused workflows**: for a project that calls one of another repository. GitHub's lockfile doesn't pin that call, so the project pins it to a commit itself.
- **OpenID Connect to a cloud**: for a project that deploys from CI. The items expect that whoever runs a copy deploys it from their own machine.
- **Runners**: GitHub's own machines start clean for each job. One's own would need that part, above all in a public repository.
- **The audit log**: it shows who changed a setting. M14 asks what the settings are now.
