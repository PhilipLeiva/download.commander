# Contributing

Thanks for helping out.

## Setup

Requires Node.js 22 (see `.nvmrc`).

```bash
npm install
cp .env.example .env.local   # optional: default paths
npm run dev
```

## Workflow

1. Pick an item from [docs/BACKLOG.md](docs/BACKLOG.md) or open an issue first for larger changes.
2. Branch from `master` (`feature/short-name` or `fix/short-name`).
3. Keep commits small, technical and incremental; write the message in the imperative ("Escape quotes in output path").
4. Before opening a PR run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build` (CI runs the same). `npm run format` fixes formatting. For a screen change, also do the browser checks in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#testing-and-checking-changes).
5. Update docs (`docs/`, README, CHANGELOG) in the same change as the behaviour they describe.
6. Open a pull request using the template.

## Rules

- Never commit secrets, API keys, `.env.local`, personal paths or personal data. Use generic placeholders in examples and fixtures.
- Generated shell commands must stay safe for untrusted input (URLs, titles, metadata).
- Follow `.editorconfig` (2 spaces, LF, UTF-8).

By contributing you agree your work is released under the [MIT License](LICENSE).
