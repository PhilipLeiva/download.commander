# Architecture

Download Commander is a client-only React 19 + Vite 6 + Tailwind 4 single-page app. It does not download anything itself: it builds `yt-dlp` and `ffmpeg` command lines for the user to copy into a terminal.

## Layout

| Path | Purpose |
|------|---------|
| `index.html`, `index.tsx` | Entry point; mounts `<App />`. |
| `App.tsx` | Almost all UI and state: header, Help, Settings, AI Metadata and Generator views. |
| `components/TerminalOutput.tsx` | Builds the `yt-dlp` command string and renders the fake terminal with copy button. |
| `components/Icons.tsx`, `components/CommandForm.tsx` | Unused / empty (see backlog #11). |
| `constants.ts` | OS detection, per-OS default paths read from `VITE_*` env vars, browser list. |
| `types.ts` | `CommandConfig` and related types. |
| `index.css` | Tailwind import and the `shimmer` keyframes. |
| `vite.config.js` / `vite.config.ts` | Duplicate configs (see backlog #7). |

## Data flow

1. `App` holds a single `config` state object, initialised from env defaults and then overlaid with `localStorage["dl-commander-config"]`.
2. Target OS and Windows terminal live in `localStorage["dl-commander-os"]` and `["dl-commander-terminal"]`.
3. `TerminalOutput` receives `config`, OS and terminal and returns the command text. No side effects.
4. The AI Metadata tab calls the Gemini REST API directly from the browser with the user's key, parses a JSON object from the reply, and renders an `ffmpeg -metadata` command.

## Configuration

Copy `.env.example` to `.env.local` (git-ignored). `VITE_*` values are baked into the bundle at build time, so they must not contain secrets. See backlog #1 about `GEMINI_API_KEY`.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000 (host 0.0.0.0)
npm run build     # outputs dist/
npm run preview
npx tsc --noEmit  # currently reports errors, see backlog #5
```

## Known issues

See [BACKLOG.md](BACKLOG.md). The most important: the API key can be inlined into the production bundle, and generated commands are not shell-escaped.

## Decisions

- No backend: keeps the tool trivially hostable and private. The cost is that any AI key is held in the browser.
- Command text is generated in the UI rather than executed, so the app has no ability to harm the machine; this changes if a desktop (Tauri) build with execution is added.
