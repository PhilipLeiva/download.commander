# Backlog

Audit date: 2026-12-09, at version 0.1.1. This is the source of truth for planned work.
Priority: **P0** fix now, **P1** next, **P2** soon, **P3** nice to have.
Size: S (under 1h), M (half a day), L (a day or more).
Model: the best fit for the work, so the strongest model is spent where it matters. A dash means the item is finished.

## Choosing a model

- **opus**: deep reasoning. Correctness and security reviews, irreversible operations, open design questions, privacy trade-offs, decisions with long consequences.
- **sonnet**: well-defined building, refactors, tests for known behaviour, documentation.
- **haiku**: small mechanical work: reading logs, running a checklist, status updates.
- Set it when an item is added or re-prioritised. When starting an item, say if another model would fit better and let the user switch.

## P0: security and correctness

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 1 | ✅ Stop bundling the Gemini key into the client | M | — | `vite.config.ts` uses `define` to inline `GEMINI_API_KEY` into the JS bundle, and the app also reads `VITE_GEMINI_API_KEY`. Any build or deploy ships the key to every visitor. Remove the `define`, keep the key only in user-entered settings (localStorage) or move the call behind a small proxy. |
| 2 | ✅ Key is sent in the URL query string | S | — | `fetch(...?key=${apiKey})` leaks into logs and history. Send it in the `x-goog-api-key` header instead. |
| 3 | ✅ Shell injection in generated commands | M | — | URL, paths and metadata values are wrapped in plain `"..."`. A value containing `"`, `$()`, backticks or `%VAR%` runs arbitrary code when pasted. `TerminalOutput` does no escaping; the ffmpeg command only escapes `"`. Write per-shell quoting helpers (POSIX, cmd, PowerShell) and unit test them. |
| 4 | ✅ Commit history contains a real name and email | M | — | All 48 existing commits carry a personal author identity and are already on `origin/master`. Rewriting needs a force push, so decide first (see "Decisions"). |
| 5 | ✅ `tsc` fails (18 errors) | M | — | Missing `stripUrlParams` and `hasConfirmedInstall` in `CommandConfig`/`AppConfig` types; `@types/react` and `@types/react-dom` not installed (all `className` errors on icons); no `vite/client` types for `import.meta.env`. |
| 6 | ✅ Retired Gemini model | S | — | `gemini-1.5-flash` is hard-coded. Make the model a constant or setting and move to a current model. |

## P1: robustness and structure

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 7 | ✅ Remove duplicate Vite config | S | — | Both `vite.config.js` and `vite.config.ts` exist. The `.js` one (with Tailwind) wins over `.ts`, so the alias and dev-server settings in `.ts` are dead. Merge into one `.ts` file. |
| 8 | ✅ Remove CDN import map from `index.html` | S | — | Import map points to esm.sh for React while Vite bundles React anyway. It is dead weight and a supply-chain risk. Also the `<link href="/index.css">` is redundant with the import in `index.tsx`. |
| 9 | ✅ Split `App.tsx` (845 lines) | L | — | Extract views (Help, Settings, Metadata, Generator), a `useConfig` hook (localStorage), a Gemini client module and command builders into `src/`. |
| 10 | ✅ Move command building out of the component | M | — | `generateCommand` lives inside `TerminalOutput`. Make it a pure function in a `lib/` module so it can be tested (also needed for #3). |
| 11 | ✅ `components/CommandForm.tsx` is empty; `components/Icons.tsx` is unused | S | — | Delete both (dead code). |
| 12 | ✅ Config effects fight each other | M | — | The effect on `[targetOS, winTerminal]` runs on mount and overwrites saved binary, ffmpeg and output paths with env defaults. Only apply defaults when the user changes OS or terminal, and keep per-OS paths. |
| 13 | ✅ Persist config safely | S | — | Validate parsed localStorage JSON against a schema or defaults; handle storage-disabled browsers. Do not persist the API key unless the user opts in. |
| 14 | ✅ `stripUrlParams` splits on `&` | S | — | Breaks URLs where the video id is not the first param (e.g. `?feature=share&v=ID`) and playlist URLs. Use `URL` and keep only needed params. |
| 15 | ✅ Defaults can be `undefined` | S | — | Fixed: generic fallbacks in `constants.ts`, defensive builder, and an error boundary. Was: `constants.ts` reads `import.meta.env.VITE_*` with no fallback, so without `.env.local` paths render as `undefined`. Provide sane generic fallbacks. |
| 16 | ✅ `alert()`/`confirm()` for errors | S | — | Replace with inline error and confirmation UI. |
| 17 | ✅ Linux support is half-present | S | — | OS type includes `linux` but the settings select only offers macOS and Windows; Linux falls back to macOS paths. Add Linux defaults and the select option. |
| 18 | ✅ `.env.example` leaks local style | S | — | Example path includes a specific conda env name (`tartube`). Use generic placeholders. |

## P2: quality, tooling and docs

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 19 | ✅ Add unit tests (Vitest) | M | — | Done: 43 tests across quoting, command builders, server validation, settings, URL cleaning, Gemini reply parsing and the UI (jsdom + Testing Library). Server HTTP behaviour is still covered only by manual checks (see #47). |
| 20 | ✅ Add ESLint and Prettier | S | — | Match `.editorconfig`; add `lint`, `typecheck`, `format` scripts. |
| 21 | ✅ Run typecheck and tests in CI | S | — | Done in `.github/workflows/ci.yml`; add lint when #20 lands. |
| 22 | ✅ Add `tsc --noEmit` script and enable `strict` | M | — | `tsconfig.json` is not strict; also drop unneeded `experimentalDecorators`, `allowJs`, and the `@types/node` dependency if unused. |
| 23 | ✅ Accessibility pass | M | — | Done: labelled form fields, keyboard-focusable checkboxes, keyboard-reachable tooltip and presets menu, `aria-pressed` tabs, live regions for copy and log, text contrast and minimum size raised, `prefers-reduced-motion` respected. Not done: a manual screen-reader run. |
| 24 | ✅ Fix README | S | — | Broken Deno install line (`<https://...>` inside a code block), license section pastes the full text while a `LICENSE` file now exists, copyright year line, roadmap is listed in the table of contents as missing. |
| 25 | ✅ Rename package/metadata consistently | S | — | Name appears as `dl-commander`, `DL-Commander`, `Download Commander`. `metadata.json` is an AI Studio leftover and says macOS/Conda only. |
| 26 | ✅ Remove stray files | S | — | Done: screenshot moved to `docs/`, favicon to `public/` and linked. `.idea`, `favicon_io.zip` and `.DS_Store` are git-ignored local files and were left alone. |
| 27 | ✅ Refresh dependencies | S | — | Done: Vite 8, plugin-react 6, Tailwind 4.3.5, Vitest 5 together; Dependabot now groups build tooling and React so peer-dependent bumps arrive in one PR. |
| 28 | ✅ Add `<meta>` description, theme colour, favicon link | S | — | `index.html` is minimal. |
| 29 | ✅ Dark mode toggle naming | S | — | `darkMode: true` actually dims the gradient; make behaviour match the label or follow `prefers-color-scheme`. |

## P3: features (from README roadmap and audit)

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 30 | ✅ Video preset: format and quality selector | M | — | `PresetType` exists in `types.ts` but is unused; only MP3 or raw video today. Add `-f`, resolution cap, container. |
| 31 | ✅ Download queue and history | L | — | Roadmap. Store past commands locally. Done: the last 25 copied or run links are kept in this browser ("Recent"). A multi-URL queue is not built; see #32. |
| 32 | ✅ Batch metadata fetching | M | — | Roadmap. |
| 33 | ✅ Playlist handling options | M | — | `--yes-playlist`/`--no-playlist`, `--playlist-items`. |
| 34 | ✅ More yt-dlp options | M | — | Subtitles, SponsorBlock, rate limit, `--download-archive`, proxy. |
| 35 | ✅ Shareable config | S | — | Import/export settings as JSON. |
| 36 | ✅ Tauri desktop app with in-app execution | L | — | Roadmap. Quoting (#3) is done; the container already provides in-app execution (#40), so reassess whether a desktop app is still wanted. Reassessed: the container covers in-app execution, so recommend dropping this unless native file access or an installer is needed. Closed: decided not to build it for now (see [POSITIONING.md](POSITIONING.md)); the container covers running downloads, and a desktop build adds signing and support cost for no legal benefit. Never bundle yt-dlp if revisited. |
| 37 | ✅ "Add to Apple Music" post-download move (macOS) | M | — | Roadmap. |
| 38 | ✅ Hosted demo (static) | S | — | Only after #1; Pages/Workers static deploy. Hosting is decided: a static build only, as a private artifact first. Responsible-use copy is in place (footer, README, POSITIONING.md). Done: `npm run build:demo` builds it (no env files read, no AI tab, no file export) and it is published as a private artifact; making it visible to others is the owner's call. |
| 39 | ✅ Replace AI metadata guesswork | M | — | The prompt only sends the URL, so the model cannot know the title. Fetch real metadata (`yt-dlp --dump-json` output pasted by the user) and ask the model to clean it up. |
| 40 | ✅ Docker/compose with in-container yt-dlp and run panel | L | — | Done: `Dockerfile`, `compose.yaml`, `server/`, `components/RunPanel.tsx`. |
| 41 | ✅ Container: job history and persistence | M | — | Jobs live in memory; persist to a volume and list past downloads and files. |
| 42 | ✅ Container: serve or list finished files | M | — | Done: `/api/files`, `/api/file`, file list in the run panel. Still open: delete files, preview. |
| 43 | ✅ Container: cookies file support | M | — | Browser cookies are unavailable; allow mounting a `cookies.txt` read-only and a `--cookies` option. |
| 44 | ✅ Container: playlist guard and progress parsing | M | — | Warn before running a playlist URL; parse `[download] x%` into a progress bar. |
| 45 | ✅ Container: optional authentication | M | — | Needed before anyone binds it beyond localhost. |
| 46 | ✅ Container: yt-dlp update strategy | S | — | Image pins at build time; document or automate rebuilds (scheduled CI build, or `yt-dlp -U` into a volume). |
| 47 | ✅ Container: server tests and CI image build | M | — | Integration test with a fake `YTDLP_BIN`; build the image in CI. |
| 48 | ✅ Container: cancel only kills yt-dlp, not its ffmpeg child | S | — | Verify process-group cleanup. |
| 49 | ✅ Container-aware UX | S | — | The page said nothing about how copying a command and Run here differ, and Settings paths silently did nothing for Run here. Done: header badge, a notice explaining both ways, a Settings banner with "(copied command only)" tags, container-aware Help. |

## P3: media player, playlists, saved history

Proposal and reasoning in [MEDIA_PLAN.md](MEDIA_PLAN.md). #50 to #56 are done (the embed preview from #55 is now #102).

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 50 | ✅ Container: inline streaming endpoint and play button | M | — | Done: `GET /api/media` with Range requests, media-extension allow-list, `nosniff`, CSP sandbox; HTML/SVG never served inline. "Play" in the file list opens a native audio/video player. |
| 51 | ✅ Mini-player, queue, Media Session, resume position | M | — | Done: bottom bar that keeps playing across tabs; previous/next, shuffle, repeat, speed, queue view with drag or arrow reordering; minimized, normal and full-window sizes (custom controls, bar-free artwork); media keys; files of 5 minutes or more resume. |
| 52 | ✅ Non-container: play local files | M | — | Done: "Play your files" with a picker and drop target, in the static page and demo. Not built: the optional folder memory (Chromium only), so files are chosen again after a reload. |
| 53 | ✅ Playlists with M3U8 export/import | M | — | Done: named playlists (container server-side, browser otherwise), reorder, M3U8 export and import, save a download as a playlist. |
| 54 | ✅ Lookups and saved history | M | — | Done: "Check link" (`/api/linkinfo`) shows title, uploader, length or item count; history keeps titles, a pin (up to 100 pinned beside the last 25), the options used (restored by "Use again"), per-entry remove, and a "Keep history" setting. Container: shared in `data/history.json`; browser: `localStorage`. Not built: thumbnails (#99) and a lookup in copy mode. |
| 55 | ✅ Player extras | L | — | Done (2026-12-16): delete a downloaded file (moved to a `.trash` folder, out of every playlist and the queue); "Play anyway" converts a file the browser cannot play (mkv, odd codecs) to a cached MP4 with ffmpeg, with progress and seeking; "Change cover" in Details writes a JPEG or PNG into an audio file (drawn as a JPEG of at most 1200 px, tags kept). The opt-in embed preview is #102. |
| 56 | ✅ Cover art and tag editing in the player | M | — | Done: embedded art in the bar and Details panel; view and edit title, artist, album, album artist, genre, date, track, composer and comment, written into the file. |
| 57 | ✅ Tag clean-up rules for container downloads | S | — | Done: `yt-dlp.conf` mounted as the system config sets album artist and composer when stated and leaves genre empty. |

## P3: notes

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 58 | ✅ Notepad for links and reference data | S | — | Done: Notes tab, one plain-text notepad saved on the server (container) or in the browser, with its links listed. |
| 59 | ✅ Tag lookup with review | M | — | Done: "Look up tags" in Details searches Apple and MusicBrainz by artist and title; a chosen match fills the form and is written only on "Save to file". Possible next steps: batch lookup, identify by sound (AcoustID), cover art from an open source. |

## P2: operations

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 60 | ✅ Backup script for a self-hosted install | S | — | Done: `scripts/backup.ps1` copies notes, job history, `.env` files and downloads into dated folders. Restore steps in [ARCHITECTURE.md](ARCHITECTURE.md). Scheduled weekly by `scripts/schedule-backup.ps1`; keeps the 2 newest and verifies them. |
| 61 | ✅ "Back up now" button on the Settings tab | M | — | Done: `server/backup.ts` copies notes, job history, downloads and settings to `BACKUP_DIR`, verified, 2 kept. |

## P3: sending links from the browser

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 62 | ✅ Send the current page from the browser | S | — | Done: `#url=` pre-fills the URL box; Firefox extension in `extension/` and a bookmarklet. Signing it for a permanent install is the owner's step. |
| 64 | Install the extension from a button in the app | S | haiku | Built. Since the rename (#107) the button looks for `public/send-to-housecast.xpi` and is hidden until that file exists. Left for the owner: have version 1.0.1 signed by Mozilla, save it there, install it from the button in a real Firefox, and decide whether to track the file in git or keep it out (a fork would otherwise serve this extension's id). The old `send-to-download-commander.xpi` can then be deleted. |

## P2: player polish

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 63 | ✅ Player controls jump when the track changes | S | — | Done: the old cover stays until the next loads, the full window keeps a fixed-size layout, and the open Details panel no longer collapses. |
| 113 | ✅ A long folder path widens the page on a phone | S | — | Done 2026-12-17: folder paths wrap in the Run panel, Settings, the backup panel and the run-on-your-computer notice. Checked in a browser at 320 px (the notice was not on screen there). |

## Decisions needed

- **Media scope (items 50 to 55):** decided: lightweight player, not a media server. Embed preview: built, opt-in (#102). See the end of [MEDIA_PLAN.md](MEDIA_PLAN.md).
- **Git history (item 4):** rewrite and force-push `master` to replace the personal author identity, or leave it. Existing clones and forks would need to re-clone.
- **Gemini integration (items 1, 39):** keep a bring-your-own-key client-side feature, or drop AI metadata entirely.

## P2: live streaming

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 65 | ✅ Live streaming server in the container | M | — | Done: Icecast built by compose, not published. |
| 66 | ✅ Go live: stream a playlist from the app | M | — | Done: go live, skip, stop. Not built: broadcasting from an outside program. |
| 67 | ✅ Share a listen link for the live stream | M | — | Done: secret link on a listen-only port (8002), published through the tunnel and tested from the public address 2026-12-14. |

## P2: data normalization

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 106 | ✅ Lyrics lookup from an online source | M | — | Done: "Find lyrics" in Details asks LRCLIB (open API, no key) with artist, title and length; results are ranked, shown with a preview, and either fill the lyrics box for review or save a timed `.lrc` beside the track (never over an existing one). Also fixed: tag saves were capped at 16 KB of JSON, so lyrics near the 20,000-character limit failed. Not built: other lyrics sources, lyrics for many files at once, offering lyrics when a track has none. |
| 95 | ✅ Lyrics with a language code, and lyrics from `.lrc` files | M | — | Done: lyrics stored the iTunes way (`lyrics-eng` and other `USLT` languages) are now read, and saving replaces that frame instead of adding a second one. `GET /api/lyrics` returns the `.lrc` (or `.srt`/`.vtt`, audio only) that shares the track's name; the Lyrics panel follows timed lines, jumps on click, and offers "Save into the file" to put the words in the tag. Not built: `SYLT` (timed lyrics inside the file), choosing among several languages, editing timings. |
| 68 | ✅ Lyrics in file metadata, with an option to show them | M | — | Done: a multi-line `lyrics` tag (up to 20,000 characters) is read and written like the other tags (ID3 USLT, m4a, FLAC and Ogg/Opus comments) from a text box in Details. A Lyrics tab and button appear in the player only for a track that has lyrics, and an opt-in checkbox ("Open lyrics when a track has them") opens the panel by itself. Not built: synced (timed) lyrics, a lyrics lookup, lyrics on the live listener page. |

## P2: live listener experience

Ideas for friends listening together, in the order to build them. See the marks below for what is done. Limits: listeners are within a few seconds of each other but not frame-exact (each browser buffers differently), and reactions, nicknames, chat and requests need a small realtime channel on the sign-in-free listener port, so each needs rate limits and text written only with `textContent`.

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 69 | ✅ Listener page: waiting room | S | — | Done: the play button works while off air; the page says it is waiting and starts the audio when the stream goes live. |
| 70 | ✅ Listener page: auto-reconnect | S | — | Done: on an error, end or 12 s stall it retries after 1, 2, 4 ... 10 s and shows "Reconnecting..."; a stream that stops makes the page wait for it to return. |
| 71 | ✅ Live stream: even volume between tracks | S | — | Done: every file goes through ffmpeg `loudnorm` (-16 LUFS) before the encoder. Single-pass, so the first second of a very quiet file can sound slightly different. |
| 72 | ✅ Listener page: track progress bar and time | S | — | Done: `.json` carries `elapsed` and `length` (ffprobe); the page ticks between polls. |
| 73 | ✅ Listener page: phone keep-alive | S | — | Done: play and pause from the lock screen and headphones (Media Session), and the button follows a pause made from outside; coming back to the page after the phone let go of the stream reconnects; an opt-in "Keep screen on" (Screen Wake Lock, remembered on the device, shown only where supported). Not verified on a real phone; iOS Safari has no wake lock, so there it is the lock-screen controls and background audio only. |
| 74 | ✅ Listener page: emoji reactions | M | — | Done: six reactions (flame, heart, raised hands, heart eyes, party, clap); a tap floats the emoji up on every listener's screen with the sender's name if they gave one. Sent as a number, rate limited per person and per room, over a server-sent-events channel on the listener port (`server/party.ts`). |
| 75 | ✅ Listener page: nicknames and who is here | M | — | Done: a nickname kept on the listener's device; names plus a guest count, shown to everyone with the page open, also while waiting for the stream. |
| 76 | ✅ Listener page: short chat and shout-outs | M | — | Done: one-line messages, rate limited; the host answers, removes messages or turns it off in the Party tab. |
| 77 | ✅ Listener requests | M | — | Done: a link or title; on approval the host's server downloads it (a title takes the first YouTube match) into the chosen playlist, and it plays next if that playlist is on air. |
| 78 | ✅ Listener page: recently played and up next | M | — | Done: the last 5 tracks with how long ago (also after the show) and the next 3; the host can hide up next in the Party tab. |
| 79 | ✅ Listener page: colours from the cover art | S | — | Done: the cover's own main colours tint the background and soft text and fade between tracks; a grey cover gives a grey page, missing art the default purple. The play button takes the cover's strongest colour. |
| 80 | ✅ Live stream: scheduled start with countdown | M | — | Done: pick a playlist and a time (up to 14 days ahead) in the Party tab; the page counts down and the music starts for everyone who pressed play. Survives a restart. One plan at a time; not repeating. |
| 81 | ✅ Listen link: generic preview in group chats | S | — | Done: Open Graph tags that say "Live Radio" only, with no track data, image or `og:url` because the link is the secret. |
| 82 | ✅ Party tab: see who is listening | S | — | Done by the Listeners panel (#76, #77): "On the page now: Sam, Ann, 2 guests", including people waiting for the stream. Join times were left out on purpose: they add little for a group of friends, and the server keeps less about people. |
| 83 | Verify the live listener changes on real devices | S | haiku | On an iPhone, add `#opus` to the listen link and choose Low, so that settings says `Now: Low (32 kbps, Opus)`: does it play for 10 minutes, also with the screen locked (#112)? Also check that the music comes back by itself after a change from wifi to mobile data (#109), and the quality levels (#104): does Low play without stopping on an iPhone, and does Automatic go down on weak mobile data, also with the screen locked? Not yet tried: the listener page on a real phone, a switch from wifi to mobile data while playing (does it reconnect?), and the loudness matching (#71) on the real library (do quiet and loud tracks sit at one level, and does a very quiet file start oddly?). |
| 84 | ✅ Listener page: artist, album, release date and lyrics | S | — | Done: `.json` carries artist, album, date and whether there are lyrics; a Lyrics button loads them from `<token>.lyrics`. |

## P1: launch and validation

From the market review of 2026-12-15 (see [MARKET.md](MARKET.md)). The build is ahead of the go-to-market: no tag or release exists, the demo is private and no outside demand has been measured. Do #85 and #86 before more features.

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 85 | Ship a first tagged release (0.2.0) | S | sonnet | Tag it from the Unreleased changelog with notes. Commit or drop the pending `compose.yaml` edit and settle the signed extension file (#64). Never publish an image that contains `yt-dlp` or `ffmpeg`. |
| 86 | Go public to measure demand | M | opus | Owner's call: make the demo visible, add a short screen recording to the README, enable GitHub Discussions, post where self-hosters gather. Log stars, clones and issues weekly in MARKET.md; there is no telemetry. |
| 87 | Set go or no-go gates for any paid layer | S | opus | Proposed, to confirm: 500 stars and 50 outside issues or discussions within 90 days of #86. Below that, stay a free project. |
| 88 | ✅ Reorder the listener extras by word-of-mouth effect | S | — | Closed 2026-12-18: overtaken. All listener extras (#73 to #82) were built before launch, so the lead pitch now rests on #83. #54 and #55 are done as well. |
| 89 | Decide how the project could earn money | S | opus | Decision. Under POSITIONING.md only donations and paid support for teams fit. A Pro licence or a managed listen-link relay needs a policy change and legal advice first. |
| 90 | ✅ Decide whether to rename the project | S | — | Decided 2026-12-15: rename to **Housecast**, accepting the overlaps below. The work is #107. "Download Commander" frames the product as a downloader, its riskiest part. Test a name without "Download" before any launch. Checked 2026-12-15 (registries, GitHub, app stores and web; no trademark register): Housecast was the first pick, but at least three small whole-house audio projects on GitHub use it, as do several podcasts, and its PyPI and Docker Hub names and .com are taken. Cratecast is used by a shared listening room on GitHub and a DJ mix series; Hearthcast by a long-running podcast. Tunehearth had no matches, but its .com was registered by someone in 2026-08 (.app is free). Still to do by the owner: a trademark register search before going public (#86). |
| 91 | ✅ Live stream: use the title tag, else the file name | S | — | Done: read before each file starts (3 s limit); the page, lock screen and Icecast announcement use it ("Artist - Title" for Icecast). |
| 92 | ✅ Run panel: suggest cookies.txt on "Video unavailable" | S | — | Done: a failed run whose log has an unavailable or sign-in error shows what to do, with different wording when a cookies file is already mounted. |
| 93 | ✅ Send-to-app bookmark beside the Firefox extension | S | — | Done: the Help card offers a draggable bookmark for any desktop browser, with pros and cons of each option and a copy button. |
| 94 | ✅ Cookies: run with a private copy of cookies.txt | S | — | Done: yt-dlp rewrites the cookie file it is given, which crashed on the read-only mount after the real error. Each run now gets a temporary copy, removed when it ends. A rotated login still needs a fresh export. |
| 107 | ✅ Rename the app to Housecast | M | — | Done 2026-12-15: interface, README, docs, package, images, CI, backup task and extension. Names kept on purpose are listed in [ARCHITECTURE.md](ARCHITECTURE.md) ("Old names kept on purpose"). The GitHub repository is now `PhilipLeiva/housecast`; the old address redirects, so never create a new repository called `download.commander`. |
| 108 | ✅ Notes: save a link that keeps failing | S | sonnet | Done: after 3 failed tries in a row in Run here, the server adds the link to the notes with the date, once. |

## P2: live stream controls

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 96 | ✅ Party tab: nicer feedback when copying the listen link | S | sonnet | "Copy link" and "Copy audio link" should confirm clearly when clicked (a check mark style change that fades back), and say so to screen readers. Done 2026-12-16: the button shows a check mark for 2 seconds, or "Not copied" if the browser refuses (`components/CopyButton.tsx`). |
| 97 | ✅ Party tab: open the live player in a new tab | S | sonnet | A button or link beside "Copy link" that opens the listener page in a new tab, so the host does not paste it by hand. Done 2026-12-16: "Open player". |
| 98 | ✅ Listener page: double-tapping a reaction zooms the screen on iPhone | S | - | Done: `touch-action: manipulation` on every element of the page, so no button or text zooms on a double tap; pinch zoom is kept. Not yet tried on the phone. Bug, reported on an iPhone 12 mini: tapping a reaction emoji twice quickly zooms the page in on it. Rapid taps on the reaction buttons must never zoom; check the other listener-page buttons (play, lyrics, chat, requests) for the same. |
| 99 | ✅ History thumbnails | S | - | Done: checking a link also keeps a small picture of it on the container, shown in History; removed with the entry. Links checked before need "Check again". Show the picture of a checked link in History. Needs a safe way: the browser must not load the site's image (it would tell that site the user's address), so the container would fetch it once through yt-dlp and serve a small copy from its data folder. |

## P2: notes as a retry list

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 100 | ✅ Notes: history of download attempts and their status per saved track | M | - | Done: each link shows Downloaded, Running, Failed, Cancelled, "Tried, result unknown" or "Not tried yet", with an expandable list of attempts and the failure reason. Limited to the jobs (last 50) and history entries (25 unpinned, repeats merged) that are still kept, so an old download can drop off. Notes is where failed downloads are kept to try again later. For each link saved in a note, show every attempt (when, run in the container or copied, and how it ended: done, failed with the reason, cancelled) so it is clear what has been tried and what is still outstanding. Uses the saved history (#54) and the container's job list. |
| 101 | ✅ Notes: show that "Use" can run it in the container | S | - | Done: each link has "Run here" (shown when signed in to the container) beside "Use"; it opens the Download tab and starts the run there with the current options, still asking first about a playlist. Most runs happen in the container. The "Use" button on a note's link should signal that the command can be run there (for example a second "Run here" button, or "Use" that offers it), so the user does not have to go back to the Download tab and press Run. |
| 102 | ✅ Preview a link before downloading (opt-in) | M | — | Done (2026-12-18): "Preview" under the link box for YouTube, Vimeo and SoundCloud. Nothing is loaded until a warning is accepted; the yes covers one site, lives in memory and ends with a reload or "Stop previews". Dailymotion refuses its player on other pages, so it is not offered. The fourth piece of #55. Show the site's own embedded player for the pasted link, off by default, with a clear warning that it loads that site's scripts and tells it the user's address. Per-session switch, never remembered silently. |
| 103 | ✅ Listener page: a settings button for personal options | M | — | Done (2026-12-16): a round button at the top right opens a settings dialog with Keep screen on (moved in), Colours from the cover, Reduce motion (follows the phone until chosen) and "Forget my nickname and settings". All on the listener's device. Not yet in it: notifications and the stream quality choice (#104). How to add an option is in [ARCHITECTURE.md](ARCHITECTURE.md). The nickname stays where it is, beside chat, because people use it while listening. |
| 104 | ✅ Live stream: 32k, 64k and 128k at once, chosen by the listener (and switched automatically on a slow connection) | L | — | Done (2026-12-16): Automatic, High, Medium and Low in the settings panel. Automatic goes down only when the music keeps stopping and a speed test shows the listener's line is slow, and comes back up carefully. Tests in a real browser also found that the station sent music about 6% too slowly (every listener ran dry after a minute) and that the 12 s stall reconnect could be cancelled; both fixed. Details in [ARCHITECTURE.md](ARCHITECTURE.md), "Live stream". Not checked on a phone yet (#83). |
| 105 | ✅ Split `server/app.ts` (1,240 lines) into modules | L | - | Done: `app.ts` is about 250 lines (server, sign-in, Host/Origin check, static files, route table); 13 modules each own one feature, one per commit with the suite green after each (`server/config.ts`, `http.ts`, `notes.ts`, `playlists.ts`, `history.ts`, `backup-api.ts`, `lookups.ts`, `files.ts`, `playback.ts`, `tag-api.ts`, `lyrics.ts`, `jobs.ts`, `live.ts`; layout and how to add a route in ARCHITECTURE.md). Tests are unchanged, so behaviour is as before. Before: | There is no `app.js`; the file that has grown is `server/app.ts`: one `createApp` function holding 14 sections (notes, playlists, live stream, auth, jobs, files, tags and cover art, play anyway, lyrics, tag lookup, history and link check, backup, routes). Worth doing: it was edited in about 20 commits in three days, so parallel sessions keep colliding on it ("changed on disk"), and every change to one section means reading or searching a 1,200-line file, which costs time and tokens. Plan: pull each section out into `server/<name>.ts` as a factory that takes one small shared context (config, `send`, `resolveInside`, the data folder), so `app.ts` keeps only the server, auth and the route table (aim for under 300 lines). One section per commit, tests green after each (the server tests already cover every section, so they are the safety net). Do it when no other session is editing `app.ts`. `App.tsx` (125 lines) and the other server files are fine as they are. |

## P1: stream reliability

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 109 | ✅ Live stream: survive failures and answer at once | L | — | Done 2026-12-16: the encoder is restarted by itself and listeners stay connected, silence covers a file that hangs, pages hear at once that the host is live, and the page reconnects after a silent stop or a change of network. Targets, lessons and how to measure are in [STREAMING.md](STREAMING.md). |
| 110 | ✅ Live stream: go on after a restart of the app | M | — | Done 2026-12-16: the same song goes on from where it was, unless the host stopped the show, the app was away for more than 10 minutes, or it keeps failing. Listeners reconnect by themselves. Details in [STREAMING.md](STREAMING.md). |
| 111 | ✅ Party tab: show how healthy the stream is | S | — | Done 2026-12-16: healthy, running low or reconnecting, with the seconds in hand, how many listen on a lower quality, and the last problems. Also fixed: a few quick skips could end the show. Details in [STREAMING.md](STREAMING.md). |
| 112 | ✅ Live stream: better sound at the low levels | M | — | Done 2026-12-16: Medium and Low are also sent as Opus, with full treble and Low in stereo, to browsers that play it. MP3 stays for Apple devices (until tried, see #83) and as the way back. Details in [STREAMING.md](STREAMING.md#formats-opus-beside-mp3). |

## P2: simpler Download page

| # | Item | Size | Model | Notes |
|---|------|------|-------|-------|
| 114 | ✅ Download page: choose Run here or Copy to my terminal | S | - | Done: with a container the page asks how to download and shows only that way (the run panel, or the command box); the choice is kept in the browser (`downloadMode`, default Run here). Without a container only the command shows. Checked at 320 px and after a reload. |
