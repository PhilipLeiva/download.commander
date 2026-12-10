# Architecture

Download Commander is a client-only React 19 + Vite 6 + Tailwind 4 single-page app. It does not download anything itself: it builds `yt-dlp` and `ffmpeg` command lines for the user to copy into a terminal.

## Layout

| Path | Purpose |
|------|---------|
| `index.html`, `index.tsx` | Entry point; mounts `<App />`. |
| `App.tsx` | Almost all UI and state: header, Help, Settings, AI Metadata and Generator views. |
| `lib/shell.ts` | Per-shell quoting (`posix`, `cmd`, `powershell`). All user-controlled values must go through `quoteArg`/`quoteProgram`. |
| `lib/commands.ts` | Pure builders for the `yt-dlp` and `ffmpeg` command lines. |
| `tests/` | Vitest unit tests (`npm test`). |
| `components/TerminalOutput.tsx` | Renders the fake terminal and copy button for the generated command. |
| `components/Icons.tsx`, `components/CommandForm.tsx` | Unused / empty (see backlog #11). |
| `constants.ts` | OS detection, per-OS default paths read from `VITE_*` env vars, browser list. |
| `types.ts` | `CommandConfig` and related types. |
| `index.css` | Tailwind import and the `shimmer` keyframes. |
| `vite.config.ts` | Vite config (React, Tailwind, `@` alias, port 3000). No secrets are injected at build time. |

## Data flow

1. `App` holds a single `config` state object, initialised from env defaults and then overlaid with `localStorage["dl-commander-config"]`.
2. Target OS and Windows terminal live in `localStorage["dl-commander-os"]` and `["dl-commander-terminal"]`.
3. `buildYtDlpCommand` (pure) turns `config`, OS and terminal into the command text; `TerminalOutput` only displays it. If a value cannot be quoted safely (e.g. a `"` for cmd.exe) it returns a `# Cannot generate...` message instead of a command.
4. The AI Metadata tab calls the Gemini REST API directly from the browser with the user's key (sent in the `x-goog-api-key` header; model set by `GEMINI_MODEL` in `constants.ts`), parses a JSON object from the reply, and renders an `ffmpeg -metadata` command.

## Configuration

Copy `.env.example` to `.env.local` (git-ignored). `VITE_*` values are baked into the bundle at build time, so they must not contain secrets. The Gemini API key is deliberately not read from the environment: the user enters it in the UI and it lives in localStorage.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000 (host 0.0.0.0)
npm run build     # outputs dist/
npm run preview
npm run typecheck
npm test
```

## Known issues

See [BACKLOG.md](BACKLOG.md). The API key is still stored in plain localStorage (#13).

## Decisions

- Quoting is allow-nothing-by-default: cmd.exe cannot escape `"` inside quotes, so such input is refused rather than half-escaped. Newlines and NULs are refused in every shell.
- No backend: keeps the tool trivially hostable and private. The cost is that any AI key is held in the browser.
- Command text is generated in the UI rather than executed, so the app has no ability to harm the machine; this changes if a desktop (Tauri) build with execution is added.
