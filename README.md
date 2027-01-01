<p align="center">
  <img src="public/icon.svg" width="128" height="128" alt="">
</p>

<h1 align="center">Meep</h1>

_Burns hotter than Keep. No bloat, no bugs, all spark._

A simple, card-style notes app (PWA) that you self-host on Cloudflare Workers, D1 and R2.

<p align="center">
  <img src="docs/meep.gif" width="830" alt="Meep on a computer and on a phone, side by side. On the computer, someone opens the category 「旅行」 (travel), writes the memo 「京都で紅葉を見る」 (see the autumn leaves in Kyoto), attaches a picture and adds the memo. It then shows on the phone too, where the memo 「牛乳を買う」 (buy milk) is deleted and brought back with 「元に戻す」 (undo).">
</p>

## Documentation

- [Installing](docs/INSTALL.md): requirements (including supported browsers), deploying to Cloudflare, configuration, API access and maintenance
- [API reference](https://oborodice.github.io/meep/): the API (`/api/v1`) that other tools use to list memos and move them to the trash
- [Contributing](docs/CONTRIBUTING.md): local development, tests, pull requests and regenerating the API spec, and the documents with the project's rules
- [Maintaining](docs/MAINTAINING.md): releasing and fixing a severe security flaw, for the maintainer
- [Security](SECURITY.md): how to report a security flaw privately

## License

[MIT](LICENSE)
