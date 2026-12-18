# Architecture

Housecast is a React 19 + Vite 6 + Tailwind 4 single-page app that builds `yt-dlp` and `ffmpeg` command lines for the user to copy into a terminal. An optional small Node server (`server/`), shipped in the Docker image, can also run `yt-dlp` inside the container and stream the log back.

## Layout

| Path | Purpose |
|------|---------|
| `index.html`, `index.tsx` | Entry point; mounts `<App />`. |
| `App.tsx` | Thin shell: tab state, `useSettings`, renders the header and the active view. Two main tabs, Download and Party, sit under the header; Help, Notes, AI Metadata and Settings open over them and close back to the last one (`home`). |
| `components/views/*` | One file per screen. `GeneratorView` is the Download tab (link, options, command, Run here, downloaded files, history). `PartyView` is the Party tab (live radio, listen link, playlists; without the container, local files and browser playlists). |
| `components/SignInForm.tsx` | The access-token form, shown by both main tabs until signed in. |
| `components/Header.tsx`, `Checkbox.tsx`, `ErrorBoundary.tsx` | Shared UI. `Checkbox` keeps a real, keyboard-focusable input. |
| `hooks/useSettings.ts` | React wrapper around `lib/settings.ts`; picks localStorage/sessionStorage or an in-memory fallback. |
| `lib/settings.ts` | Pure settings logic: defaults, validation of stored data, per-target path profiles, legacy migration, key storage. |
| `hooks/useTheme.ts` | Resolves the Theme setting (Match system / Vivid / Dark) to what to draw and follows OS changes. |
| `lib/gemini.ts` | Gemini request and reply parsing. |
| `lib/args.ts` | Pure `yt-dlp` argument builder shared by the browser (quoted text) and the server (spawn argv). Must stay free of DOM and `import.meta.env`. |
| `components/AdvancedOptions.tsx` | "More options" panel (quality, container, playlist, subtitles, SponsorBlock, limit, proxy, archive). Text fields show an inline hint and `aria-invalid` when a value would be left out. |
| `lib/history.ts`, `hooks/useHistory.ts`, `components/HistoryPanel.tsx`, `components/LinkCheck.tsx` | Saved history: the last 25 links plus pinned ones (up to 100), each with the title the site reports (from "Check link"), the options used and how it was used. With the container it lives in `DATA_DIR/history.json` (shared by every device); otherwise in `localStorage` key `dl-commander-history`. The "Keep history" setting (`config.keepHistory`, default on) stops new records. See "Saved history and link check" below. |
| `lib/embed.ts`, `components/LinkPreview.tsx` | The opt-in preview of the pasted link. See "Link preview" below. |
| `lib/progress.ts`, `lib/urls.ts` | Pure helpers: `[download] x%` parsing, yt-dlp version age, batch URL list parsing. |
| `components/BatchMetadata.tsx` | AI Metadata batch mode: up to 10 links, asked one at a time, each result loaded into the editor on request. |
| `lib/runner.ts` | Browser client for the container API. |
| `components/views/NotesView.tsx`, `hooks/useNotes.ts`, `lib/notesStore.ts`, `lib/notes.ts` | The Notes tab: one plain-text notepad with its links listed. See "Notes" below. |
| `hooks/useHealth.ts`, `components/ModeNotice.tsx` | One `GET /api/health` check at the top of `App`. Its result (`undefined` checking, `null` no container, else health) drives the header badge ("Container connected"), the copy-versus-Run-here explanation under the options, the Settings banner and the "(copied command only)" tags, and the Help text. |
| `lib/media.ts` | Allow-list of playable extensions with fixed MIME types, shared by the server and the UI. |
| `components/PlayerBar.tsx`, `hooks/usePlayer.ts` | Mini-player pinned to the bottom of the page and its queue state. State lives in `App` so playback survives tab changes; also Media Session (hardware keys), speed and resume. |
| `server/tags.ts`, `lib/tags.ts`, `components/TrackDetails.tsx` | Read tags and cover art (ffprobe/ffmpeg) and rewrite tags; the editable field list shared with the UI; the Details panel. |
| `components/LyricsView.tsx`, `lib/lyricsPref.ts` | The Lyrics tab of the player panel (shown only when the file's `lyrics` tag is set) and the "open lyrics automatically" choice, kept in `localStorage` key `dlc.lyrics.auto`. Lyrics are rendered as text, never HTML, one element per line with `dir="auto"` so right-to-left lines align right (plain lyrics are split on any line-break style). Timed lines scroll to the current line; a wheel, touch, key or pointer press inside the list pauses that for 6 s so the listener can read ahead, and clicking a line resumes it. `lib/lyrics.ts` parses `.lrc` and `.srt`/`.vtt` and chooses what to show (a timed sidecar, else the tag, else an untimed sidecar); `GET /api/lyrics?path=` (`handleSidecar` in `server/app.ts`) finds the sidecar beside a track: same stem, `.lrc` first, then `.srt`/`.vtt` (including `name.en.vtt`), at most 512 KB, each candidate checked with `resolveInside`. |
| `server/lookup.ts`, `lib/lookup.ts` | Tag lookup: asks Apple and MusicBrainz, then orders and flags the matches. |
| `server/lyricsLookup.ts`, `lib/lyricsLookup.ts` | Lyrics lookup: asks LRCLIB (`lrclib.net/api/search`), drops instrumentals, empty and oversized answers, and ranks by recording length, title, artist and timed lyrics. |
| `lib/queue.ts`, `lib/resume.ts` | Pure queue logic (next/previous, repeat, shuffle) and remembered positions (`localStorage` key `dl-commander-positions`, files of 5 minutes or more, 100 kept). |
| `components/PlayerPanel.tsx`, `components/QueueList.tsx` | The player drawer with its "Up next" and "Details" tabs; queue rows with cover thumbnails (loaded when scrolled into view), drag or arrow reordering and remove. |
| `components/ui.ts`, `components/Thumb.tsx` | The shared button, icon-button and field styles (use these rather than new class strings), and the lazy cover thumbnail used by the queue and file list. |
| `lib/playlists.ts`, `hooks/usePlaylists.ts`, `components/Playlist*.tsx` | The user's named playlists of downloaded files (container only). See "Playlists" below. |
| `components/FileList.tsx` | The downloaded files: tap a media row to play, add to queue, download. |
| `index.css` motion | `.view-enter` brings a screen in (fill `backwards`, so no transform lingers to trap fixed children); `details::details-content` animates every collapsible where the browser supports it. Tailwind `animate-in` classes need a plugin this project does not have, so do not use them. |
| `components/RunPanel.tsx` | "Run here" button and live log; renders only if `GET /api/health` succeeds. |
| `server/app.ts` | `createApp(config)`: dependency-free `node:http` server. It holds only the server, sign-in, the Host/Origin check, static files and the route table (about 250 lines); every feature is a module it wires up. A factory so tests can start it with a fake yt-dlp. |
| `server/config.ts`, `server/http.ts` | `ServerConfig` and `configFromEnv`; `send`, the one JSON reply helper. |
| `server/notes.ts`, `playlists.ts`, `history.ts`, `backup-api.ts` | One module per saved thing: the notepad, playlists, saved history with link check and pictures, and the "Back up now" route. Each is `createX(cfg)` and returns its handlers. |
| `server/jobs.ts` | Download jobs: yt-dlp runs, log, retries, cancel, job history in `jobs.json`, and the `/api/jobs` routes. `createJobs(cfg, { notes })` returns `launch` and `busy` for the live stream's requests. |
| `server/files.ts`, `playback.ts`, `tag-api.ts`, `lyrics.ts`, `lookups.ts` | The download folder (list, download, delete to `.trash`, `resolveInside`, the only path check), inline streaming with Range and "play anyway", tags and cover art, lyrics beside a file, and the two lookups that leave the machine (sharing one rate limit). They take `resolveInside` rather than their own path checks. |
| `server/live.ts` | The live stream and party over HTTP: builds the station, listen port, planned start and party from `stream.ts`, `party.ts` and `schedule.ts`, and has the `/api/stream` and `/api/party` handlers. |
| `server/index.ts` | Entry point: `configFromEnv`, listen, shutdown. Runs directly under Node >= 22.18 (type stripping). |
| `server/validate.ts` | Request validation (http(s) URL, booleans, safe output template). |
| `Dockerfile`, `compose.yaml` | Image (Node + yt-dlp binary with checksum check + ffmpeg + deno) and compose service. |
| `lib/shell.ts` | Per-shell quoting (`posix`, `cmd`, `powershell`). All user-controlled values must go through `quoteArg`/`quoteProgram`. |
| `lib/commands.ts` | Pure builders for the `yt-dlp` and `ffmpeg` command lines. |
| `tests/` | Vitest tests: `*.test.ts` (logic, node) and `ui.test.tsx` (jsdom, Testing Library). |
| `eslint.config.js`, `.prettierrc.json` | Lint (typescript-eslint, react-hooks) and format rules; both run in CI. |
| `public/` | Static files served as-is (the icons). `favicon.svg` is the source; `favicon.ico` and the square `apple-touch-icon.png` are rendered from it with ImageMagick. `server/icon.ts` holds copies for the listener port, which serves no files (a test compares them). |
| `components/TerminalOutput.tsx` | Renders the fake terminal and copy button for the generated command. |
| `components/Icons.tsx`, `components/CommandForm.tsx` | Unused / empty (see backlog #11). |
| `constants.ts` | OS detection, per-OS default paths read from `VITE_*` env vars, browser list. |
| `types.ts` | `CommandConfig` and related types. |
| `index.css` | Tailwind import and the `shimmer` keyframes. |
| `vite.config.ts` | Vite config (React, Tailwind, `@` alias, port 3000). No secrets are injected at build time. |

## Data flow

1. `useSettings` holds one `Settings` object (config, target OS and terminal, per-target path profiles, key preference). It is loaded through `loadSettings`, which validates every stored value by type and falls back to defaults, and saved through `saveSettings` as one versioned JSON blob (`dl-commander-config`, version 2). Pre-profile data is migrated on load.
2. Paths (binary, ffmpeg, output) are remembered per target (`mac`, `linux`, `windows:<terminal>`): changing the target saves the current paths and loads that target's own. The Gemini API key is stored apart from the blob: in `sessionStorage` (this tab only) by default, in `localStorage` only if the user ticks "Remember".
3. `buildYtDlpCommand` (pure) turns `config`, OS and terminal into the command text; `TerminalOutput` only displays it. If a value cannot be quoted safely (e.g. a `"` for cmd.exe) it returns a `# Cannot generate...` message instead of a command.
4. The AI Metadata tab calls the Gemini REST API directly from the browser with the user's key (sent in the `x-goog-api-key` header; model set by `GEMINI_MODEL` in `constants.ts`), parses a JSON object from the reply, and renders an `ffmpeg -metadata` command. The user can paste what the site reports (output of `yt-dlp --dump-single-json`, or plain text); `summariseInfo` keeps only a few known fields (max 3000 chars) and the prompt tells the model to use those facts instead of guessing from the URL.

## Command options

`buildYtDlpArgs` (`lib/args.ts`) owns every flag. Fixed flags are plain strings; anything user-supplied is `{ value }` so shells quote it. Free-text options go through `isValid*` checks (playlist items, speed limit, proxy, subtitle languages): the browser builder silently omits invalid ones (the UI shows why), and the server (`server/validate.ts`) rejects them with 400. Enum options (quality, container, playlist mode) are checked against the lists in `types.ts`, which the server also imports, so the Docker runtime stage copies `types.ts`. Video-only options (quality, container, subtitles) are ignored in audio mode. The archive file is `archive.txt` inside the output folder.

## Container-aware wording

With a container the page asks "How do you want to download?" (`ModeNotice`) and shows only the chosen way, kept in the settings as `downloadMode` (`run` or `copy`, default `run`; a value that is not one of those falls back to `run`): **Run here** shows the run panel (`RunPanel`, its file list and past runs), **Copy to my terminal** shows only the command box. Without a container there is no choice and the command is always shown. While the container check is still running, a user who chose Run here sees neither until it answers, so the page does not flicker. "Run here" on a Notes link switches the mode to `run`. Two ways to use a command: copy it (uses everything in Settings) or Run here (container's own yt-dlp and ffmpeg, saves to the mounted folder; ignores Target, the three paths, browser cookies and the Apple Music option, and `useQuickJS` should stay off because QuickJS is not installed there). When adding a setting, decide which of the two it affects and, if it is copy-only, wrap its label in `<CopyOnly show={container} />` in `SettingsView`, so the page never leaves the user guessing.

## Hosted demo build

`npm run build:demo` (`vite build --mode demo`) writes a static build to `dist-demo/` for the hosted demo. In demo mode `vite.config.ts` sets relative asset paths (`base: './'`), turns `IS_DEMO` on (`constants.ts`), and sets `envDir: false` so **no `.env*` file is read**: `VITE_*` values are inlined into the bundle, and a developer's `.env.local` holds personal paths. The demo hides the AI Metadata tab, the Gemini key and the settings export (the hosting frame blocks outside requests and file downloads), skips the container health check and adds a footer line. Before publishing, scan the bundle for personal strings, for example `grep -c "<your username>" dist-demo/assets/*.js`. The demo is published as a private artifact first; sharing is the owner's choice. Never use a normal `npm run build` output for the demo.

## Public access through a Cloudflare tunnel

The running container can be reached from outside without opening a port: an existing Cloudflare tunnel (cloudflared on the host) routes a public host name to `http://127.0.0.1:8080`. Steps, all reversible:

1. In the tunnel's remote configuration add an ingress rule `<host name> -> http://127.0.0.1:8080` above the final `http_status:404` rule, and add a proxied `CNAME <sub> -> <tunnel id>.cfargotunnel.com` DNS record.
2. In a git-ignored `.env` next to `compose.yaml` set `ALLOWED_HOSTS=localhost,127.0.0.1,[::1],<host name>` (otherwise every request answers 403 "Host or origin not allowed"; cloudflared forwards the original `Host`) and a long random `AUTH_TOKEN`. Compose reads `.env` automatically.
3. `docker compose up -d` to recreate the container, then check `https://<host name>/api/health` shows `authRequired: true`.

Keep `AUTH_TOKEN` set whenever the app is public: anyone who can reach it can otherwise start downloads on the host. Cloudflare Access in front of the host name adds a second gate. To take it offline, remove the ingress rule and DNS record (and the host from `ALLOWED_HOSTS`).

## Notes

One notepad of at most 100,000 characters (`NOTES_MAX_CHARS`). The state lives in `App` (`useNotes`), so switching tabs never drops an edit; it saves 600 ms after the last keystroke.

- With the container: `DATA_DIR/notes.json` (the `data` volume), shared by every browser that opens the app and kept across rebuilds. `docker compose down -v` deletes it.
- Without a server (dev page, static demo), or if the server has no `DATA_DIR`: `localStorage` key `dl-commander-notes`, this browser only.
- Each server save carries the revision it started from, so a page left open elsewhere gets a 409 and a choice ("Load the other version" or "Keep mine") instead of overwriting newer notes. An unreadable `notes.json` is never overwritten: requests answer 500 until it is fixed or removed.
- A link that fails 3 tries in a row in Run here (`FAILS_BEFORE_NOTE`) is appended to the notes by the server, with the date, unless it is already there. Tries include the bot-check retries, so one blocked run is enough; otherwise it takes three runs. A successful download resets the count and cancelled runs do not count. The count comes from the job history, so it survives restarts while those jobs are kept. Needs `DATA_DIR`; a page with unsaved notes gets the usual conflict choice.
- "Run here" on a link (only when signed in to the container) sets the URL, sends a `runRequest` from `App` to the Download tab, and `RunPanel` presses its own Run button once, so the playlist warning behaves as for a click (`tests/notes-run-ui.test.tsx`).
- Link status is worked out in the browser (`lib/attempts.ts`) from `GET /api/jobs` (each failed run carries `error`: the last `ERROR:` line, else the last log line, 300 characters) and the saved history; nothing new is stored. Links match after `cleanUrl` strips tracking parameters. History `run` entries count only when no job for the link is left. Both sources are capped (`MAX_JOBS_KEPT`, `HISTORY_LIMIT`), so a status can drop off; a permanent record would need its own file. The job list is re-read every 3 s only while something runs.
- Notes are not part of the settings export. Back them up with `docker compose cp app:/data/notes.json notes-backup.json`; restore with the same command reversed, then reload the page.

## Playlists

The user's own playlists; unrelated to yt-dlp's playlist options. `lib/playlistStore.ts` has two stores with one interface:

- **Container:** `DATA_DIR/playlists.json`, shared by every browser and covered by both backups. Items are paths relative to the downloads folder.
- **No server (static page, demo):** `localStorage` key `dl-commander-playlists`. Items are file names, because a browser does not say where a chosen file is; they play once a file of that name is open (`hooks/useLocalFiles.ts`, held in `App` so it survives tab changes).

Behaviour:

- Names are chosen by the user: trimmed, 1 to 80 characters, unique ignoring case. A file appears once per playlist. Limits are in `lib/playlists.ts`.
- The whole list is stored with a revision, like notes. The browser applies each change as a function of the list, so on a conflict it reloads and applies the same change again.
- A file that is gone shows as not found (or "open the file") and is skipped when playing; it is not removed. Not judged when the container's file list is at its 500 limit.
- M3U8 export writes paths relative to the downloads folder. Import in the container matches by path, else by a file name only one file has; in the browser it keeps file names. The export button is hidden in the demo, whose frame blocks downloads.
- "Save as playlist" after a run: the server passes `--print-to-file after_move:filepath <temp file>` (this keeps the normal log) and returns the media files as `files` on the job and its `end` event. Offered for two or more files.
- Playlist ids do not use `crypto.randomUUID`, which is missing over plain HTTP on a LAN address.

## Live stream

`server/stream.ts`, `icecast/`, `hooks/useStation.ts`, `components/LiveStation.tsx`.

**Read [STREAMING.md](STREAMING.md) before changing anything here**: what keeps the stream responsive and unbroken, the faults found so far, what happens when a part fails, and how to measure.

The Party tab's copy buttons are `components/CopyButton.tsx`: the label swaps for 2 seconds to "Copied" or "Not copied", and a hidden `role="status"` line says the same to screen readers. "Not copied" matters because a browser offers no clipboard on a plain http address other than localhost. "Open player" is an ordinary link to the listen link with `rel="noopener noreferrer"`, so the new tab gets no handle on the app.

```
playlist files -> ffmpeg (one per file, to raw PCM) -> pacer -> ffmpeg (one, MP3 at 128k, 64k and 32k, Opus at 64k and 32k) -> icecast (one mount each) -> app listener port -> listeners
```

- **Why Icecast, not SHOUTcast:** open source and built by compose from Alpine's package; official SHOUTcast is closed source with its own licence. Listener players treat them alike (ICY titles).
- **Why two ffmpegs:** the encoder keeps one connection to Icecast, so listeners stay on across tracks. Only whole PCM frames are passed on, so a skip cannot shift channels.
- **Quality levels** (`server/levels.ts`): High 128k (`<token>.mp3`, the address from before there were levels, also "Copy audio link"), Medium 64k (`<token>.64.mp3`), Low 32k mono (`<token>.32.mp3`). Medium and Low also exist as Opus (`.64.ogg`, `.32.ogg`), which browsers other than Apple's get; see [STREAMING.md](STREAMING.md#formats-opus-beside-mp3). One ffmpeg encodes them all (about 4% of one CPU core), and the levels start and fail together. The limit of 25 listeners is for all levels together. `icecast/start.sh` needs a mount and a source slot per encoding (`SOURCES`) (a test compares the two), so **rebuild both containers** when a level changes: an old Icecast image allows one source and the whole stream fails to start.
- **Burst sizes are not arbitrary.** Icecast sends a new listener `burst` bytes at once, which is the listener's cushion and their delay. Chrome hands audio on in blocks of 32 KB (seen in tests: at 32k a 4 s burst stalled every 8 to 9 s on a perfect line, and 128k with Icecast's default 64 KB took 4.6 s to start). With 128, 64 and 48 KB each level starts in under a second and none stalls. Listeners are therefore 8 s behind the broadcast (Low 12 s), so a skip is heard that much later.
- **Pacing** (`server/pace.ts`): the app feeds the encoder by the wall clock, on one timeline per show, 8 s ahead. Do not go back to ffmpeg's `-re`: it follows the machine's monotonic clock, which under Docker Desktop was measured 6.5% slow (the wall clock is corrected in jumps of 2 s or so), and it starts anew with every file. Every listener ran out of music after about a minute. `scripts/check-stream.mjs` checks a station.
- **Sent is not heard.** The host's status (`GET /api/stream`) is about the file being sent; what listeners are told (`.json`, `.art`, `.lyrics`, recently played) follows `onAir`, the track whose `startedAt` has come.
- **Choosing the level** is done by the page (`pref-quality`: `auto`, `128`, `64`, `32`). It changes the address of the one `<audio>` element, so there is a gap of about half a second and never an echo. Automatic starts with High. It goes down when the music stopped twice in a minute, or once for over about 6 s, *and* `<token>.probe` (48 KB) does not arrive at twice the speed of the level: the station or the server can also be what paused, and a lighter stream would not help. It goes up one level when a new track starts after 3 calm minutes (or after 12, in a long file), if the page is visible and the same test has room for the better level. If that level fails within 5 minutes, the wait doubles, up to 30 minutes.
- **Stall detection:** Chrome sends one more `timeupdate` after the music has stopped, so the page looks at `currentTime` before it believes the music goes on. Browsers also send `pause` just before `ended` when the connection closes (for example, the host starts another playlist); only a `pause` without `ended` is the listener's own.
- **Only the listener port is published** (`STREAM_PORT`, 8002, on 127.0.0.1). Icecast has no published port; the listener server answers `GET|HEAD` on a few addresses, plus `<token>.events` and `POST <token>.say` (see "Listeners together"), and 404 to everything else: `/listen/<token>` (the listener page), `/listen/<token>.json` (live, name, title, track, art, elapsed and length in seconds, artist, album, date, whether there are lyrics, listeners, `recent`, `next`, `startsIn`), `/listen/<token>.lyrics` (the lyrics tag of the file on now, plain text; 404 if none), `/listen/<token>.art` (cover picture of the file on now, read with ffmpeg when each file starts; 404 if none) `/listen/<token>.probe` (test data for the speed check) and `/listen/<token>.mp3`, `.64.mp3`, `.32.mp3` (the audio), so a public route cannot reach the app, Icecast's admin pages or the source login. It has no sign-in: the random token is the secret, kept in `DATA_DIR/stream.json`. At most 25 listeners.
- **Listener settings panel** (in `server/listener-page.ts`; `tests/listener-page.test.ts`, "settings"). A round button at the top right (`#settings-btn`) opens a dialog (`role="dialog"`, `aria-modal`): a bottom sheet on a phone, a centred card on a wide screen. Focus goes to the close button on opening, Tab stays inside, Escape, the cross or a tap on the dark area close it, and focus returns to the button. Everything in it is kept in this browser's `localStorage` and is never sent to the server: `pref-quality` (see "Choosing the level" above), `keepAwake` (the existing wake-lock option, moved in; hidden and explained where `navigator.wakeLock` is missing), `pref-colours` (cover colours on or off: `tint` keeps the last hue, so turning them back on needs no new picture), `pref-calm` (reduce motion; unset means follow the phone's own setting, and choosing motion on a phone that asks for less adds `body.motion`, which the media-query rule respects), plus "Forget my nickname and settings", which removes `keepAwake`, `nickname`, `pref-quality`, `pref-colours`, `pref-calm` and `listenerKey` and nothing else. **To add an option:** put a labelled checkbox (or control) in the right group in the `#settings` markup, read it from `store` at the end of the script, add its key to `SAVED` so "Forget" clears it, and add a case to the settings tests. Planned for the panel: notifications.
- **Listener page** (`server/listener-page.ts`): the address to share. One fixed HTML document with a play button, what is on, listener count and volume; the title is the file's title tag, or the file name if it has none (also what Icecast announces, as "Artist - Title"); `track` counts files played so the page can tell two tracks with the same title apart; it shows artist, album and release date under the title, a Lyrics button when the file has lyrics (fetched when opened, written with `textContent`), the cover (and sets it as the lock-screen picture), titled "Live Radio" with the playlist name under it unless that is just "Radio"; it plays `<token>.mp3` in an `<audio>` element and polls `<token>.json` every 5 s. Nothing is interpolated into it (JSON is written with `textContent`), and its CSP names the sha256 of its own style and script (`tests/helpers.test.ts` checks the hashes still match, and `tests/listener-page.test.ts` runs the page's script in jsdom against stubbed answers, because a mistake in it only shows as "Cannot reach the stream", so edit the page and the test will tell you if the policy is stale). `no-referrer` and `noindex` because the address is the secret. Every element has `touch-action: manipulation`, so a quick double tap (reactions) never zooms on iPhone; pinch zoom stays on for accessibility, so never add `user-scalable=no` (a test checks both). Chat apps that unfurl the link see a fixed Open Graph preview ("Live Radio", "Tap play to listen along."): no track, cover or `og:url`, because the address is the secret and a preview is cached by whoever fetches it (`tests/listener-page.test.ts` checks this). The `.mp3` address still works for VLC and similar ("Copy audio link"); old links keep working. Browsers need a click before audio starts, so there is no autoplay at page load; but a click while the stream is off is a "waiting room" join: the page remembers it and starts the audio itself when `.json` says live. Dropped connections retry at once and then after 1, 2, 4 ... 10 s (a `waiting` stall of 12 s counts as dropped, and so do 15 s without progress), each time with a fresh `?r=` so nothing is served from cache; the server ignores the query. The progress bar runs from `elapsed` at each poll, so it is the server's clock, not the listener's buffer. Cover-art colours: when the cover loads, the page draws its middle square (the part it shows; video thumbnails often carry side bars) onto a 48x48 canvas. `paletteOf` groups like pixels in OKLab, keeps the three groups that matter most (by share, colourful ones favoured, groups under 3% ignored), and darkens each only as far as light text needs, keeping its hue; two colours are never averaged into a third, and a grey cover gives a grey page. `--c1..--c3` are the background and `--t1`, `--t2` the soft text, set on `body.style` (allowed by the CSP) and registered with `@property` so they fade over 1.6 s (browsers without it switch at once; reduced motion turns the fade off). A failed load or no art puts the default purple back. `--a1`, `--a2` colour the play button from the most colourful group, at a lightness that keeps its white icon readable. Sliders and checkboxes stay purple. Phone keep-alive: Media Session play/pause/stop handlers drive the same start/stop as the button, an audio `pause` that the page did not cause (lock screen, headphones) stops it too, metadata is set only when the track or its art changes, and on `visibilitychange` to visible the page reconnects if the stream was dropped meanwhile. "Keep screen on" is a checkbox, shown only where `navigator.wakeLock` exists, kept in `localStorage`; the lock is requested only while listening and re-requested when the page becomes visible (browsers drop it when hidden). Every file is run through `loudnorm` (I=-16, TP=-1.5) in the decoder (`LEVEL` in `server/stream.ts`) so tracks play at one level; it is single-pass, so a very quiet file's first moments can differ slightly.
- A playlist is copied at "Go live" (later edits apply next time, except an approved song request, which is put next with `playNext`) and repeats. Missing files are skipped; if none can be played it stops. After a restart of the app the show goes on by itself if it was away for less than 10 minutes (`onair.json`, see [STREAMING.md](STREAMING.md#after-a-restart-of-the-app)).
- API: `GET /api/stream`; `POST /api/stream` `{ action: "start", playlistId } | { action: "schedule", playlistId, at } | { action: "unschedule" | "skip" | "stop" | "newLink" }`. Signed-in only. `health.stream` says whether it is set up.
- Env: `STREAM_ICECAST_URL`, `STREAM_SOURCE_PASSWORD` (streaming is off without both; compose supplies an internal default), `STREAM_PORT`, `STREAM_PUBLIC_URL`.
- Gotchas: ffmpeg sends the source with no length or chunking, which Node's HTTP server rejects, so `tests/stream.test.ts` fakes Icecast with plain sockets. Windows may reserve ports or another program may hold them (8001 was taken on the first machine).
- Publishing through a tunnel: add an ingress rule `<host> -> http://127.0.0.1:8002` as for the app (see above). `ALLOWED_HOSTS` does not apply to this port. Check the provider's terms on serving media.
- If a new public host answers an empty 404, the tunnel client may not have applied the change: compare `version` at `http://127.0.0.1:20241/config` with the version in the dashboard, and restart the `Cloudflared` service (elevated) if it is behind. This briefly interrupts every site on the tunnel.
- A CDN may cache `.mp3` addresses, errors included, and keep serving the stale copy while the origin answers 503. Every refusal from the listener port is sent `no-store`; if a link is stuck, purge that one address.

### Recently played, up next, planned start

- **Recently played:** the station keeps the last 10 tracks that produced sound (`recent` in `server/stream.ts`), in memory. It outlives a show, so the last song can be looked up after it, and is cleared with a new link. The page shows 5.
- **Up next:** the next 3 playable files by title, looked up when a track starts (`lookAhead`; names are remembered per show). Requests added with `playNext` are included. The host can hide it from listeners (`upNext` in `party.json`); the Party tab always shows it.
- **Planned start:** `server/schedule.ts` keeps one plan (`{ at, playlistId }`) in `DATA_DIR/schedule.json`, at most 14 days ahead. It checks at least every 30 s rather than setting one long timer, so sleep or a clock change does not throw it off. If the server was down at the time, it starts when it is back within 10 minutes, else the plan is dropped. The playlist is read when it starts, so later edits count. If that playlist is already on, nothing happens; if another one is, it is replaced. A failure is shown as the stream's error in the Party tab.
- The page gets seconds (`startsIn`, `ago`), never times of day, because a listener's clock may be wrong. Browsers still need a click before audio, so people have to press play before the start ("You are in").

### Listeners together: nicknames, chat, song requests

`server/party.ts`, `lib/party.ts` (types and text checks), the second half of the script in `server/listener-page.ts`, `components/ListenerRoom.tsx`, `hooks/useParty.ts`.

- **Channel:** one server-sent event stream per open page, `GET /listen/<token>.events?k=<key>`, with four events: `station` (no data: something about the stream changed, so the page reads `.json` now), `room` (your name, who is here, the switches, your own requests), `chat` (the last 40 messages; the page adds only new ones) and `reaction` (`{ e, n }`: which emoji, and the nickname if there is one). Everything a page sends goes to `POST /listen/<token>.say` as JSON `{ k, type: "name" | "chat" | "request" | "react", text }`. Server-sent events rather than WebSocket: no dependency, reconnects by itself, passes ordinary proxies. A comment every 20 s keeps quiet connections open. A new realtime feature adds an event and a `type`, not another connection: a browser allows few per host.
- **Reactions** travel as a number (`REACTION_COUNT` in `server/party.ts`); the page owns the emoji (`EMOJI` in `server/listener-page.ts`), so keep the two the same length. They stay available when the host turns the chat off.
- **Who is here** is whoever has that stream open, so it counts open pages; "listening" is still the number of audio connections.
- **Key:** 32 random hex digits the page makes and keeps in `localStorage`. It carries the name and the rate limits over a dropped connection (remembered 30 minutes) and is never sent to anyone else. It is not a login: somebody with the link can make new ones, which is why there are also limits for everyone together. The remedy for abuse is "New link", which drops everybody and the chat.
- **Limits:** 100 open pages, 4 per key; 8 reactions in 5 s per key with 200 ms between them, and 40 a second in all; 5 messages in 10 s per key and 60 a minute in all; 3 requests waiting per key, 30 in all. Names are unique (compared after NFKC, ignoring case and spaces); "Host" and "Guest" are reserved. Text is one line without control or direction-changing characters and is only ever written with `textContent`; links in the chat are not clickable.
- **Requests do nothing until the host approves them.** Approving runs an audio download with tags and cover, `--no-playlist --playlist-items 1`: the link, or `ytsearch1:<text>` for a title, which the host can edit first. It counts as a normal job (history, `MAX_RUNNING_JOBS`) and does not use cookies. When it finishes, the file goes at the end of the chosen playlist and, if that playlist is on air, plays next. Links must be `http(s)` to a public host name without port or sign-in, so a request cannot point the server at itself or the network around it; a redirect or a public name that resolves to a private address is not caught, so the host should look at the link.
- **Kept:** the switches in `DATA_DIR/party.json`. Names, chat and requests are in memory and gone after a restart.
- Tests: `tests/party.test.ts` (two-sided, with the fake yt-dlp), `tests/listener-page.test.ts`, `tests/stream.test.ts` (an approved request is played next).

## Old names kept on purpose

The app was called Download Commander until December 2026 (backlog #90, #107). These still carry the old name, because changing them would lose or orphan something:

| Kept | Why |
|---|---|
| `dl-commander-*` browser storage keys | Settings, API key, history, notes, playlists and positions are stored under them |
| `format: dl-commander-settings` | Settings files already exported must still import |
| `dlc_session` cookie and the text it is derived from | Signed-in devices stay signed in |
| `.dlc-edit-` prefix | Leftover temporary files are still recognised |
| Extension id `send-to-download-commander@...` and its menu id | Firefox would treat a new id as a different add-on |
| `dl-commander-backups\dl-commander-*` (weekly script) | Copy jobs outside the repo may match these names |
| Checkout folder and Compose project name | Compose names the `data` volume after the folder; a new name starts with an empty volume |

## Backup and restore

There are two kinds of backup. Each keeps its **2 newest**, verifies every copied file by SHA-256 before keeping it (writing `manifest.sha256`), and prunes only after a good run.

| | `scripts/backup.ps1` (weekly task) | "Back up now" (Settings tab, `server/backup.ts`) |
|---|---|---|
| Folder | `%USERPROFILE%\dl-commander-backups\dl-commander-<date>-<time>` | `BACKUP_DIR` (default `./backups`), `housecast-app-<date>-<time>` |
| Notes, job history, downloads | yes | yes |
| `.env*` files (secrets) | yes | no |
| Browser settings | no | yes (`settings.json`) |

```powershell
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
powershell -ExecutionPolicy Bypass -File scripts\schedule-backup.ps1
```

- Script options: `-Destination <folder>` (ideally another drive; refused inside the repo), `-Keep <n>`, `-SkipDownloads`. The container must exist, running or not. Each run adds `OK` or `FAILED` to `backup.log` in the destination; a failed run removes its `.partial` folder.
- The task "Housecast backup" runs Sundays at 12:00 while the user is signed in, and catches up after a missed time. Docker must be running. `-Day`, `-At` and `-Remove` change it; re-run it after moving the repo.
- Button backups made before the rename are called `dl-commander-app-*`; they still count towards the 2 kept, newest by date. The script's folders keep the old name.
- Button: `POST /api/backup` `{ "settings": "<export JSON>" }`, signed-in only, one at a time, answers with a summary and never serves backup content. Shown when `BACKUP_DIR` is set (`health.backup`). On Linux the host folder must be writable by uid 1000. A very large downloads folder can outlast a proxy's request timeout (Cloudflare: 100 s); the backup still finishes.
- Saved history (`history.json`) is in `/data`, so both include it. Not included in either: the browser-only history of a browser without the container, playback positions, `cookies/`.

Restore, from the repo folder, with `<backup>` being one of the dated folders:

1. Copy the files in `<backup>\env` back into the repo folder and the contents of `<backup>\downloads` into the downloads folder.
2. `docker compose up -d`, then `docker compose stop`.
3. `docker compose cp <backup>\data\. app:/data`
4. `docker compose run --rm --no-deps --user root --cap-add CHOWN app chown -R node:node /data`, so the server can still write the restored files.
5. `docker compose start`, then import the settings file (`settings.json` from a button backup, or your own export) on the Settings tab. A button backup has no `env` folder.

## Settings export

`exportSettings` / `importSettings` (`lib/settings.ts`) write and read a JSON file (`format: dl-commander-settings`). The API key and the current URL are never exported, and an import is passed through the same type checks as stored settings, so a hand-edited file cannot inject unknown values.

## URL cleaning

`cleanUrl` (`lib/args.ts`) is used for both the copyable command and container runs. YouTube hosts keep only `v` (or only `list` on `/playlist`); other sites lose known tracking parameters (`utm_*`, `fbclid`, `si`, ...) and keep the rest.

## Sending links from the browser

`lib/incoming.ts` and `hooks/useIncomingUrl.ts` read `#url=<link>`, on load and on `hashchange`, put it in the URL box, switch to the generator and remove it from the address. Only http(s) links up to 4000 characters are accepted.

`extension/` is a Manifest V3 Firefox add-on (no build step) that opens a tab at that address. `target.js` holds the pure helpers, `background.js` the toolbar button and context menu, `options.js` the server address (`storage.local`). `tests/extension.test.ts` runs the background script against a fake `browser` object.

Decisions and why:

- **Opens the app instead of calling the API.** The server refuses other origins and the sign-in cookie is `SameSite=Strict`; posting to `/api/jobs` would mean loosening both on a server that can start downloads.
- **Pre-fill only.** Any website can link to a local app, so a link must never start a job.
- **Fragment, not query.** It is not sent to the server, so it stays out of server and tunnel logs.
- **Bookmark.** The same Help card always offers a bookmarklet from `bookmarkletFor(origin)` in `lib/incoming.ts`; it opens `<origin>/#url=<page>`. React refuses `javascript:` hrefs, so the link gets its `href` through a ref. The extension option still appears only in Firefox with the signed file.
- **Install button.** `components/InstallExtension.tsx` (Help page) shows only in Firefox and only when `HEAD /send-to-housecast.xpi` answers `application/x-xpinstall`. The signed file lives in `public/`; the server sends that type and answers 404, not the page, when it is missing. It is served without sign-in, like the rest of the page. Replace it after each signed version.
- **A new tab each time.** Reusing an open one needs broader permissions.

Gotchas: bump `version` in `manifest.json` for every signed build (Mozilla refuses a repeat), and keep `gecko.id` unchanged or Firefox treats it as a different add-on. The folder is excluded from the Docker image.

## Player layout stability

Changing track must not move the controls. When touching the player, keep these:

- Tags and art arrive after the track changes. `useArtwork` (`components/Artwork.tsx`) keeps the old picture until the new one has loaded; while tags are pending, the Details form of the previous file stays, `inert`.
- In the full window the cover sits in a square slot whatever its shape (or without one), the title row has a fixed height, a video uses the same square, and video keeps an invisible seek bar as a spacer. In the bar, video is 16:9.

## Container server

API (all JSON except the event stream):

| Method and path | Purpose |
|-----------------|---------|
| `GET /api/health` | `{ ok, authRequired, loggedIn, ytDlp, downloadDir, hostDownloadDir, cookiesFile }` (only `ok`, `authRequired`, `loggedIn` before sign-in); the UI uses it to decide whether to show the run panel. |
| `POST /api/login`, `POST /api/logout` | Only when `AUTH_TOKEN` is set. Login compares the token in constant time, sets an HttpOnly, SameSite=Strict cookie holding an HMAC of the token (no server-side sessions) and allows 5 failures per minute. Every other `/api/*` route answers 401 without the cookie. |
| `POST /api/jobs` | Start a job from a whitelisted set of options. Returns the job summary. |
| `GET /api/jobs`, `GET /api/jobs/:id` | List jobs / one job with its log. |
| `GET /api/jobs/:id/events` | Server-sent events: `line` and a final `end`. |
| `DELETE /api/jobs/:id` | Cancel: SIGTERM to the job's whole process group (yt-dlp, its PyInstaller child, ffmpeg), SIGKILL after 5 s. Jobs are spawned `detached` so they have their own group; on Windows (development only) just the child is signalled. |
| `GET /api/notes`, `POST /api/notes` | Read and save the notepad (`{ text, rev }`). 409 if `rev` is not the current one; 404 without `DATA_DIR`. |
| `GET /api/playlists`, `POST /api/playlists` | Read and save all playlists (`{ playlists, rev }`). 409 if `rev` is not the current one; 404 without `DATA_DIR`. |
| `GET /api/party`, `POST /api/party` | The host's side of the listener page: who is there, chat, requests. `{ action: "say", text } \| { action: "delete" \| "decline", id } \| { action: "approve", id, text, playlistId } \| { action: "settings", settings: { chat, requests, upNext } }`. Answers with the new state. |
| `POST /api/backup` | Back up to the mounted folder (see "Backup and restore"). |
| `GET /api/files` | Files under the download directory, newest first (max 500, depth 4, partial files hidden). |
| `GET /api/media?path=<relative path>` (also `HEAD`) | Stream a downloaded media file inline for the player. Only extensions in `lib/media.ts` (415 otherwise); fixed `Content-Type`, `Accept-Ranges` and single-range `206`/`416` replies so seeking works, `nosniff`, `Content-Security-Policy: sandbox`. Same `realpath` containment as `/api/file`. |
| `GET /api/lyrics?path=` | `{ kind: 'lrc' \| 'captions', name, text }` for the lyrics file beside a media file, else 404. |
| `GET /api/tags?path=` | `{ tags, hasArtwork }` for a media file. |
| `POST /api/tags?path=` | `{ "tags": { ... } }`: rewrite those tags in the file (empty string removes one). JSON only; only the names in `lib/tags.ts`; 409 while that file is already being saved, 422 (file untouched) if it cannot be done safely. |
| `GET /api/artwork?path=` | Embedded cover art as JPEG or PNG (type decided from the bytes); 404 if none. |
| `POST /api/lyrics-lookup` | `{ "artist", "title", "duration"? }` returns `{ candidates, unavailable }` with `plain` and `synced` (.lrc) text per candidate. JSON only; shares the 15-a-minute limit with `/api/lookup`. |
| `POST /api/lyrics?path=` | `{ "lrc" }`: writes `<name>.lrc` beside the track (201). Timed text only, 512 KB at most, never replaces a file (409). |
| `POST /api/lookup` | `{ "artist", "title" }` returns `{ candidates, unavailable }`. JSON only; 15 a minute (429). |
| `GET /api/file?path=<relative path>` | Download one file as an attachment. The path is resolved with `realpath` and must stay inside the download directory. |

Security model: `yt-dlp` is started with `spawn` and an argv array (never a shell); the client cannot choose the binary, paths or arbitrary flags; the output template must be relative without `..`; requests need a `Host` in `ALLOWED_HOSTS` (default localhost) and a matching `Origin` if present, and POSTs must be `application/json`. The compose file publishes the port on 127.0.0.1 only, runs the container read-only with all capabilities dropped, and mounts `./downloads`. Without `AUTH_TOKEN` there is no authentication, so keep the port on localhost. `useCookiesFile` is a boolean: the client can never choose the cookies path (`COOKIES_FILE`, mounted read-only from `./cookies`).

Media playback: `/api/media` is the only route that serves file content inline from the app origin, so an `.html` or `.svg` file in the downloads folder must never be playable (allow-list plus a test). Browsers cannot play every download (mkv, some codecs, webm on Safari); the player then offers the Download link. To use a larger library tool, mount the same downloads folder into Jellyfin or Navidrome; this player is only for listening to or checking what you just downloaded. Plan and later phases: [MEDIA_PLAN.md](MEDIA_PLAN.md).

Tags and cover art (`server/tags.ts`): read on demand, no database. Saving copies the file with `-c copy` to a hidden `.dlc-edit-*` file next to it, probes the copy, and only then renames it over the original, keeping the modified time. The copy is rejected if a stream or the cover art is missing or a value did not stick. ffmpeg runs with `-protocol_whitelist file,pipe` so a file that is really a playlist cannot fetch URLs. Gotchas: Ogg/Opus keep tags on the audio stream, and ffmpeg cannot write their cover art back as a picture, so those are rewritten from the audio with a `METADATA_BLOCK_PICTURE` tag passed in an ffmetadata file (too long for the command line). Rewriting an mp4/m4a can drop nonstandard tags. `lyrics` maps to whichever lyrics key the file already has (`lyrics`, `lyrics-<lang>` from iTunes-style `USLT` frames, `unsyncedlyrics`); on save the first is replaced and other languages' copies are cleared (`fileChanges` in `server/tags.ts`). It is a tag like the others but is allowed `MAX_LYRICS_LENGTH` (20,000) characters and line breaks, which are normalised to `\n` on save; ffmpeg maps it to USLT (mp3), the lyrics atom (m4a) and a `LYRICS` comment (FLAC, Ogg/Opus). Very long lyrics go on the ffmpeg command line outside Ogg, which is fine in the Linux container but could hit Windows' command-length limit if the server runs natively. This is the only feature that changes files in the downloads folder. Env: `FFMPEG_BIN`, `FFPROBE_BIN`. Tests use the real ffmpeg and are skipped if it is missing.

Player gotchas: views unmount on tab change, so anything that must keep playing belongs in `App`. `PlayerBar` keeps one `<audio>` (or `<video>`) element and changes its `src`, because browsers may refuse to autoplay a freshly created element. A `Track` is only an id, title and URLs, so local files can use the same player (#52). Signing out clears the queue. The full window has its own controls (`FullControls`, `SeekBar`) and artwork (`Artwork`); the queue and details share one drawer (`PlayerPanel`), a sibling of the player column (a bottom sheet in the full window), so opening it never moves the media element. Its exit animation is timed in `PlayerBar` (`PANEL_EXIT_MS`, matching `.panel-out`). `QueueList` drags with pointer events, not HTML drag and drop, which touch screens largely lack; rows that change place are animated with the Web Animations API (skipped under reduced motion). `lib/artwork.ts` finds the plain bars many thumbnails have baked in, from a 96px copy, and the frame crops them; the backdrop is a 6px copy stretched, so no blur filter runs. `/api/artwork` sends an ETag and answers 304 without running ffmpeg. The player has three sizes (minimized, bar, full window); only classes and siblings change, so keep the media element at the same place in the tree or playback restarts. There is no close button: "Clear queue" in the queue panel dismisses the player. Escape closes the drawer first, then leaves the full window.

YouTube bot check: "Sign in to confirm you're not a bot" is often intermittent (measured Dec 2026 on one link without cookies: 4 of 8 plain attempts passed, 7 of 8 with `player_client=default,web_safari`). A failed run whose log contains that message is run again, up to 3 tries, 3 s apart (`retryDelayMs`), adding that extractor argument from the second try. The first try stays at yt-dlp's defaults. This only applies to Run here, not the copied command. If every try fails, the fix is waiting or `cookies.txt`.

Gotchas: the yt-dlp standalone binary unpacks itself into `/tmp`, so the tmpfs must be mounted `exec` (default tmpfs is `noexec` and yt-dlp fails with "failed to map segment"). Job summaries and the last 300 log lines of each (max 50 jobs) are written to `DATA_DIR/jobs.json` (a named volume at `/data`) when a job finishes, written to a temp file and renamed; on start, jobs that were `running` are marked failed. Compose sets `init: true` so a tiny init process reaps orphaned children (without it a Node PID 1 leaves zombies). The server tests (`tests/runner-server.test.ts`) run the real server against `tests/fixtures/fake-yt-dlp.mjs`; the process-group test needs Linux and is skipped on Windows, CI runs it.

Downloads live in a bind mount (`${DOWNLOADS_DIR:-./downloads}:/downloads`), not a named volume, so files are visible on the host. `HOST_DOWNLOAD_HINT` is display-only text for the UI.

Env vars: `PORT` (8080), `HOST`, `DOWNLOAD_DIR`, `STATIC_DIR`, `YTDLP_BIN`, `MAX_RUNNING_JOBS` (2), `HOST_DOWNLOAD_HINT`, `ALLOWED_HOSTS` (comma-separated host names, default localhost; compose passes it through), `AUTH_TOKEN`. Local development: `npm run dev:server` (API on 8080, needs yt-dlp on PATH) next to `npm run dev` (Vite proxies `/api`).

### Adding an API route

Put it in the module that owns the thing (or a new `server/<name>.ts` with a `createX(cfg, deps)` factory that returns its handlers), then add one line to the route table in `handleApi` in `server/app.ts`. Modules never import each other's internals: what they share is passed in (`resolveInside` for any path under the download folder, `launch` and `busy` for starting a download, the `PlaylistStore`). Node runs these files as they are, so import types with `type` and use no enums or parameter properties. The server tests start the whole app (`createApp`), so they cover every module.

## Tag lookup

Runs on the server, only when the button is pressed, and sends artist and title only. Result cards have `dir="auto"` (as the lyrics results do), so an Arabic or Hebrew match is right-aligned with its button on the left, while a Latin transliteration from Apple in the same list is not. Results are never applied without review, because a search for a remix returns the original. Text fields only: Apple's terms license its artwork and previews for promoting its store, so do not add them. Apple allows about 20 searches a minute. MusicBrainz asks for at most one a second and often answers 503, so that is retried once; it supplies no genre. Tests point `lookupSources` at a local fake.

## Lyrics lookup

"Find lyrics" in Details asks LRCLIB, a community database with an open API and no key, and sends the artist, the title and the track length only. It is a separate button from "Look up tags" so that nothing leaves the machine without a click. Lyrics are copyrighted: the lookup is for the person's own files, nothing is stored or cached on the server, and answers are shown for review. "Use lyrics" only fills the Lyrics box (written on "Save to file"); "Save timed (.lrc)" writes the sidecar, and the server refuses to overwrite one. Gotchas: answers are validated as text and size-limited like any outside data; `JSON` bodies are capped at 16 KB by default, so the tag save and the `.lrc` save pass their own larger limits (`TAG_BODY_LIMIT`, `LRC_BODY_LIMIT` in `server/app.ts`), without which a long lyric fails with "Request too large"; each result card has `dir="auto"` so it follows its title (a Hebrew or Arabic song gets a right-aligned, mirrored card; a Latin title with an Arabic part stays left-to-right); the result list is scrolled into view only after its slide-in animation finishes, because measuring during it is off by the slide distance. Tests point `lookupSources.lrclib` at a fake server and use invented lyrics only.

## yt-dlp config in the container

`compose.yaml` mounts `yt-dlp.conf` read-only at `/etc/yt-dlp.conf`. The server does not pass `--ignore-config`, so these options apply to every job in addition to the generated arguments. They are not shown in the command preview. Plain `docker run` without the mount behaves as before. A single-file bind mount can keep the old content after an editor replaces the file; run `docker compose up -d --force-recreate` if an edit does not take effect.

The file also paces requests (`--sleep-interval 5`, `--max-sleep-interval 10`, `--sleep-requests 1`). YouTube answers "This content isn't available, try again later" once a guest session passes its rate limit (about 300 videos/hour, about 1000 page/player requests/hour; about 2000 videos/hour with an account, so cookies help). The delay applies to every site and every "Run here" job; remove those lines for full speed.

## Configuration

Copy `.env.example` to `.env.local` (git-ignored). `VITE_*` values are baked into the bundle at build time, so they must not contain secrets. The Gemini API key is deliberately not read from the environment: the user enters it in the UI and it lives in localStorage.

## Commands

```bash
npm install
npm run dev       # http://localhost:3000 (host 0.0.0.0)
npm run build     # outputs dist/
npm run preview
npm start         # API + built frontend on :8080 (needs yt-dlp on PATH)
docker compose up --build
npm run typecheck
npm run lint
npm run format       # Prettier (format:check in CI)
npm test             # Vitest: unit tests plus jsdom UI tests (tests/ui.test.tsx)
```

## Testing and checking changes

A second copy of the server can run beside the container, on its own ports and throwaway folders (PowerShell, from the repo root):

```powershell
npm run build
New-Item -ItemType Directory -Force "$env:TEMP\hc\dl" | Out-Null
$env:HOST='127.0.0.1'; $env:PORT='8099'; $env:STREAM_PORT='8098'; $env:DOWNLOAD_DIR="$env:TEMP\hc\dl"; $env:DATA_DIR="$env:TEMP\hc\data"; node server/index.ts
```

Set `HOST`: the default is `0.0.0.0`, and without `AUTH_TOKEN` the copy is open to the network. The variables stay set in that shell. A server left running keeps port 8099, and the next one stops with `EADDRINUSE`.

jsdom does no layout, so check a new or changed screen in a real browser:

- a real file, as another program writes it, not only one this app wrote;
- very long content, and scrolling by hand while the view follows along;
- widths of 320, 390 and 768 px, with a long folder path as well as a short one;
- a right-to-left language (the tests can only assert `dir="auto"`);
- every other list or card built the same way.

Test gotchas:

- A new request made when a view opens shifts the call order in UI tests that read `fetch` calls by index. Answer by URL in new tests.
- A size limit has to hold at every layer: send a maximum-size value through the real route, not only through the validator.
- The tag tests run real ffmpeg and are the slow ones. While working, run the files you touched (`npx vitest run tests/ui.test.tsx`), then `npm test` before pushing.
- Outside services are pointed at local fakes (`lookupSources`). Fixtures use invented lyrics and no personal names or paths.

## Known issues

See [BACKLOG.md](BACKLOG.md). The API key is still stored in plain localStorage (#13).

## Decisions

- Quoting is allow-nothing-by-default: cmd.exe cannot escape `"` inside quotes, so such input is refused rather than half-escaped. Newlines and NULs are refused in every shell.
- No backend: keeps the tool trivially hostable and private. The cost is that any AI key is held in the browser.
- Command text is generated in the UI rather than executed, so the app has no ability to harm the machine; this changes if a desktop (Tauri) build with execution is added.
- Distribution is limited to a static command builder and a self-hosted container; no hosted downloader, no prebuilt image or installer containing yt-dlp, no bundled yt-dlp in a desktop app. Full reasoning in [POSITIONING.md](POSITIONING.md).

## Link preview

The only part of the app that loads another site's page, so it is opt-in and narrow:

- `embedFor(link)` in `lib/embed.ts` knows YouTube, Vimeo and SoundCloud. The frame address is rebuilt from an id that matched a strict pattern, never taken from the link. To add a site, add its rule and tests there, then try a real link in a browser: Dailymotion was dropped because its player answers 403 on other pages.
- No request is made before the warning is accepted. The yes is per site and held in `App` state (`previewSites`), so it survives tab changes but not a reload. Do not persist it, export it or make it a setting.
- The frame is sandboxed (`allow-scripts allow-same-origin allow-presentation`): it keeps its own origin, and cannot open windows or navigate the app, so "Watch on YouTube" inside it does nothing.
- YouTube gets this page's origin as referrer, because without it the player stops with error 153; the warning says so. The others get `no-referrer`. YouTube uses `youtube-nocookie.com` and Vimeo `dnt=1`.
- Hidden in the demo build, whose host does not allow frames. If the app page ever gets a Content-Security-Policy, `frame-src` must list the three player hosts.

## Saved history and link check

- **Pure rules** in `lib/history.ts`, used by the browser and the server: `HistoryOp` (`add`, `info`, `pin`, `remove`, `clear`), `applyOp`, `parseOp`, `parseHistory`. The client never sends a whole list: it sends one change and the server applies it to its own copy, so two devices cannot overwrite each other. `GET /api/history` answers `{ entries }`; `POST` answers the new list. The server file is only rewritten after the old one parsed, so a corrupt file is never replaced by an empty list.
- **Limits:** 25 recent plus up to 100 pinned. Repeating a link and command moves it to the top and keeps its pin and title.
- **Options snapshot** (`cleanSnapshot`): only the audio/video choice, quality, container, playlist mode and items, subtitles, sponsor block and the metadata/thumbnail boxes. Never paths, proxy, cookies, rate limit or API key; `parseOp` drops anything else, so the server could not store them even if asked. "Use again" restores the link and these options, nothing else.
- **Link check** (`POST /api/linkinfo` `{ url, useCookiesFile? }`, `server/linkinfo.ts`): runs `yt-dlp --dump-single-json --no-download --flat-playlist --playlist-end 200` with a 40 s limit, and keeps only title, uploader, length and (for a playlist) item count. http(s) only; 20 a minute and 2 at once. A sign-in wall gives a fixed message; every other failure says "Could not read that link", never the command line or a path (the cookies copy is private and deleted after). The page tries `cookies.txt` once when the first answer is the sign-in message.
- **Privacy:** history stays on the user's device or container and is never sent anywhere; it is left out of exported settings (only the on/off flag is exported). The stored command text can contain the user's own output path, as before.
- **Pictures** (`server/thumbs.ts`, #99). The page asks for one with `picture: true` in the link check (only while "Keep history" is on). The server fetches the site's picture once, re-draws it with ffmpeg as a JPEG of at most 240 px wide, and keeps it as `DATA_DIR/thumbs/<id>.jpg`; the id (start of the SHA-256 of the copy) goes into the entry as `info.thumb` and the page loads `GET /api/thumb?id=` (signed in only). So the browser never contacts the site; the container does, once per check, without cookies. A picture that cannot be fetched is not an error: the check answers without one. yt-dlp's `--write-thumbnail` was not used because it would extract the link a second time and has no address rules.
- **Picture fetch rules:** the address is chosen by the site, so http(s) on the standard port only, public addresses only (checked on the resolved address the connection uses, so a name cannot change in between; IPv6 outside 2000::/3 is refused), at most 3 redirects with each one checked, 5 MB, 8 s. Only JPEG, PNG or WebP judged from the bytes, at most 40 megapixels, and ffmpeg reads from a pipe with no other protocol allowed. `allowPrivatePictures` exists for tests only and has no environment variable.
- **Picture clean-up** runs with each history change: pictures of removed entries go at once, "Clear history" removes them all, and a picture nobody used within 24 hours of its check goes too. Entries saved before this have no picture until "Check again".
- **Not built:** "Check link" in copy mode (without the container), because the page cannot run yt-dlp.

## Player extras: delete, change cover, play anyway

- **Delete** (`DELETE /api/file?path=`, `deleteFile` in `server/files.ts`). Never erases: the file is renamed into `<downloads>/.trash/<time>-<name>` (same folder, so it is a rename and costs no space), and the user can move it back by hand. `list` skips `.trash` and the endpoint refuses paths already in it. The same call removes the path from every playlist (one rev bump; a playlists file that cannot be read is left alone, not rewritten) and answers how many it touched; the page also drops it from the player queue. Refused with 409 while a tag save on that file is running. A lyrics file beside the track is a separate file and stays. There is no "empty trash" yet.
- **Change cover** (`POST /api/artwork?path=`, body is the picture, `image/jpeg` or `image/png`, 8 MB at most; `writeArtwork` in `server/tags.ts`). The bytes must really be a JPEG or PNG (judged from the bytes), and are re-drawn by ffmpeg as a JPEG of at most 1200 px so a huge photo never bloats every file. Audio files only (mp3, m4a, flac, ogg, opus; video keeps its own). It works like `writeTags`: build a copy, check it kept every audio stream and every tag and now has a picture, then replace the original, keeping its modified time; the original is untouched on any failure. mp3/m4a/flac get an `attached_pic` stream; Ogg and Opus get a `METADATA_BLOCK_PICTURE` tag (the existing `oggArgs`). A body declared over the limit is read and discarded (up to four times the limit) before the 413, so the browser can show the message. The player adds `&v=<n>` to the artwork address after any save so the new picture is fetched.
- **Play anyway** (`server/convert.ts`; `POST|GET|DELETE /api/convert?path=`; `GET /api/media?path=&as=mp4`). When the media element fires an error the player offers "Play anyway". The container converts the file once with ffmpeg (H.264 + AAC, `+faststart`; audio-only when there is no video stream) into `DATA_DIR/converted/<key>.mp4` (or the temp folder without a data folder), reporting progress from `-progress` against the file's length. The key is a hash of the real path, size and modified time, so an edited file converts again. One conversion at a time (a second gets 429 "busy"); the cache is trimmed oldest first to 3 GB and half-written `.part` files are removed on the next run. The converted copy is served by the normal Range code (`as=mp4` swaps in the cached file and the type), so seeking works; the original is never changed. The page polls once a second (`hooks/useConvert.ts`), and "Cancel" kills ffmpeg. Not built: converting ahead of time, or playing while it converts.
