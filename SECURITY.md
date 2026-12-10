# Security Policy

## Supported versions

Only the latest release on `master` is supported.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting ("Security" tab, "Report a vulnerability") on this repository. Expect an acknowledgement within a week.

## Scope notes

- The app runs entirely in the browser and never executes commands. Relevant issues include command-injection in generated commands, leaking of the user's API key, and XSS.
- Never put real API keys in `.env.example` or commit `.env.local`.
