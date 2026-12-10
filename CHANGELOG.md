# Changelog

All notable changes are documented here. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG, CI workflow, issue and PR templates.
- Developer docs: `docs/ARCHITECTURE.md` and `docs/BACKLOG.md`.

### Added
- Docker support: `Dockerfile` and `compose.yaml` with yt-dlp, ffmpeg and deno; a small Node server and a "Run here" panel that runs downloads in the container and streams the log, shows which host folder files are saved to, and lists finished files with download links. `DOWNLOADS_DIR` chooses the host folder.

### Changed
- Upgraded Vite to 8, @vitejs/plugin-react to 6, Tailwind and Vitest; grouped Dependabot updates; GitHub Actions bumped to v5.
- Generated `yt-dlp` and `ffmpeg` commands are now shell-quoted per terminal (POSIX, cmd, PowerShell); unsafe input is refused with a message. URLs are preceded by `--`.
- The AI Metadata request sends the key in a header and uses a configurable, current model (`gemini-2.5-flash` by default).
- Single `vite.config.ts` (the duplicate `.js` config was removed).

### Fixed
- Page went blank when pasting a URL without a `.env.local` (undefined default paths); defaults now fall back to PATH and the current directory, and an error boundary shows errors instead of a blank page.
- Type errors; added `typecheck` and `test` scripts and run them in CI.

### Security
- The Gemini API key is no longer inlined into the bundle or read from `VITE_GEMINI_API_KEY`.

## [0.1.1]

- Initial public version: command generator, Windows/macOS targets, AI metadata assistant, help and settings views.
