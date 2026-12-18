# Changelog

All notable changes are documented here. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Changed
- Download page: with a container you now choose how to download, Run here or Copy to my terminal, and only the chosen one is shown (the command box or the run panel). The choice is remembered in the browser; Run here is the default. Without a container the page still just shows the command.
- The server code is split into one module per feature (`server/app.ts` went from 1,380 to about 250 lines: server, sign-in and the route table). No change in behaviour.
- New icon, a house on dark purple, for the app and now also the live radio page.

### Fixed
- The star of a pinned History entry is now yellow, and the tick after adding a file to a playlist is green; both stayed grey.
- A long folder path no longer makes the page wider than a phone screen.
- Live stream: at Low, a restart of Icecast could stop the music with a decoding error.
- Live stream: pressing Skip a few times quickly no longer ends the show.
- Live stream: it no longer ends when Icecast or the encoder fails for a moment. It starts again by itself and listeners stay connected, usually without hearing it. A file that hangs is skipped instead of leaving listeners cut off.
- Listener page: waiting listeners hear the music about a second after the host goes live (it took up to 6), the title changes at once, and the page reconnects by itself after a change of network, a failed status check or a silent stop.
- Downloads and conversions run at a lower priority, so they do not disturb the live stream.
- Live stream: music was sent slightly slower than it plays (about 6% on Docker Desktop, plus a moment per track), so every listener's player ran dry after a minute or so. It now keeps to the clock, and listeners have 8 seconds in hand instead of 4. A skip is heard that much later.
- Listener page: High starts in under a second instead of almost five; the automatic reconnect after the music stops can no longer be cancelled by accident; listeners stay on when the host starts another playlist; the title changes when the song is heard; "Forget my nickname" now really forgets the nickname.
- Listener page: tapping a reaction twice quickly no longer zooms the page on iPhone (`touch-action: manipulation`; pinch zoom still works).
- YouTube "This content isn't available, try again later" (rate limit) on big batches: container downloads now wait 5-10 seconds between videos and 1 second between requests, set in `yt-dlp.conf`.
- Runs that use cookies.txt no longer end in a Python traceback ("Read-only file system"): each run uses a temporary copy of the file.

### Added
- Download tab: "Preview" plays a YouTube, Vimeo or SoundCloud link in the site's own player before you download it. Off by default: it says what the site will learn and asks first, for each site, and forgets the answer when the page is reloaded.
- History: a small picture beside each checked link. The container fetches it once and keeps its own copy, so your browser never contacts the site; it is deleted with the entry.
- Notes: each link shows whether it has downloaded, with every attempt, how it ended and why it failed.
- Notes: a "Run here" button on each link downloads it in the container, without going to the Download tab first.
- Live stream: Medium and Low sound much better (Opus, and Low is now stereo) in browsers that play it. Others, iPhones among them, get MP3 as before. Rebuild both containers (`docker compose up --build -d`).
- Live stream: after a restart, crash or rebuild of the app the show goes on by itself with the same song, if it was away for less than 10 minutes. Stop the stream first to stay off air.
- Party tab: a health line for the live stream. It shows whether the stream is healthy, running low or reconnecting, who listens on a lower quality, and the last problems.
- A link that fails to download three times is saved in Notes to try again later.
- Party tab: "Open player" opens the listener page in a new tab, and both copy buttons now confirm on the button itself, or say that nothing was copied.
- Listener page: settings shows which quality and format (Opus or MP3) is playing.
- Listener page: sound quality. High (128k), Medium (64k), Low (32k, mono) or Automatic, which goes lower on a slow connection and back up when there is room. Rebuild both containers (`docker compose up --build -d`).
- "Find lyrics" in the player's Details panel searches LRCLIB by artist, title and track length. "Use lyrics" fills the lyrics box for review, and "Save timed (.lrc)" writes the timed version beside the track so the player follows along.
- Listener page: a settings button opens a panel with Keep screen on, Colours from the cover, Reduce motion and "Forget my nickname and settings". All kept on the listener's device.
- Container: delete a downloaded file from the file list. It is moved to a `.trash` folder (not erased) and leaves every playlist.
- Player: "Change cover" in Details puts a JPEG or PNG into an audio file's tags.
- Player: "Play anyway" converts a file the browser cannot play (such as .mkv) to MP4 in the container, with progress, then plays it with seeking.
- Lyrics in Arabic, Hebrew and other right-to-left languages are right-aligned line by line, in the player, in the Details box and in lyrics and tag lookup results (each card follows its title), and tag fields follow the direction of what is typed; lyrics with Windows line breaks no longer show stray gaps.
- Container: "Check link" shows the title, uploader and length (or item count) of a link before downloading.
- Saved history: pin links to keep them, see their titles, restore the options they were used with, remove entries; with the container it is shared across devices. New "Keep history" setting (Settings tab).
- Live stream: plan a start time. The listener page counts down and the stream starts by itself, also after a restart of the container.
- Listener page: the songs that were played (also after the show) and what is up next. The host can hide up next.
- Listener page: emoji reactions that float up on everyone's screen.
- Lyrics next to a track: a same-named `.lrc` file (or captions for audio) shows in the Lyrics tab with the current line highlighted; click a line to jump there, or save the words into the file.
- Lyrics saved by iTunes and other taggers with a language code are now shown, and editing them replaces them rather than adding a duplicate.
- Listener page: the background, soft text and play button take the colours of the cover art of the track on now, and fade from one track's colours to the next.
- Listener page: choose a nickname, see who is here, chat with everyone, and request a song by title or link (also while waiting for the stream to start).
- Party tab: see who has the listen page open, chat as Host, remove messages, and approve or decline song requests; an approved song is downloaded into the playlist and plays next. Chat and requests can each be turned off.
- Listener page: a generic link preview ("Live Radio") for group chats, with no track details.
- Listener page: play and pause from the phone's lock screen, picks the stream back up when you return to the page, and an optional "Keep screen on" while listening.
- Listener page: shows artist, album and release date, and a Lyrics button when the track has lyrics.
- Help page: "Send pages here from your browser" offers a draggable bookmark (any desktop browser) beside the Firefox extension, with the pros and cons of each and a copy button for the bookmark code.
### Changed
- The app is now called **Housecast** (it was Download Commander). Saved settings, history, notes, playlists and sign-ins carry over. The Docker image is now `housecast`; the checkout folder should keep its name, because Compose names the data volume after it.
- The Firefox extension is now "Send to Housecast" (1.0.1). The install button looks for `public/send-to-housecast.xpi`, so it stays hidden until a newly signed file is there.
- Live stream: the track title comes from the file's title tag (the file name when there is none); players that show stream info get "Artist - Title".
- Run panel: when a download fails with "Video unavailable" or a sign-in error, it suggests using a signed-in `cookies.txt`.

### Added
- Listener page: join while the stream is off and it starts by itself when you go live; it reconnects after a dropped connection; shows elapsed and remaining time of the track.
- Live stream: tracks are loudness-matched so volume does not jump between them.
- Lyrics: a multi-line text box in the player's Details panel writes lyrics into the file's tags. Tracks that have lyrics get a Lyrics tab and button, and an opt-in checkbox opens them automatically.
- Listener page shows the cover art of the track on now, is titled "Live Radio", and passes the cover to the phone's lock screen.
- Container: broadcast a playlist as a live stream (Icecast) with a listen link to share; skip, stop, or replace the link.
- Playlists with your own names: create, rename and delete them, add, remove and reorder files, play one, and export or import M3U8.
- Container: after a download of several files, save them as a playlist in download order.
- Without the container: play audio and video files from your computer, with playlists kept in the browser.
- Live stream: the listen link now opens a page with a built-in player (play, volume, what is on, listener count). "Copy audio link" gives the plain stream for VLC.
- Two main tabs: Download for everything that fetches files, Party for playlists, live radio and the listen link.
- An "Install extension" button on the Help page in Firefox, shown once a signed copy is in `public/`.
- Send the current page or a link to the app: a Firefox extension (`extension/`) and a bookmarklet, both using the new `#url=` address that fills the URL box.
- Player controls no longer jump when the track changes, including between covers of different shapes, tracks without art and videos.
- Container: "Look up tags" in the player's Details panel finds album, genre, year and track number on Apple and MusicBrainz; you pick a match and save it.
- Notes: a notepad for links and anything else to keep, saved as you type (on the server with the container, otherwise in the browser). Links in it are listed with a button to put one back in the URL box.
- Container: `yt-dlp.conf` (mounted by `compose.yaml`) adds album artist and composer tags when the site states them and no longer writes the site's category as genre.
- Container: a run blocked by YouTube's intermittent "confirm you're not a bot" check is retried automatically (up to 3 tries).
- LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG, CI workflow, issue and PR templates.
- Developer docs: `docs/ARCHITECTURE.md` and `docs/BACKLOG.md`.

### Added
- Docker support: `Dockerfile` and `compose.yaml` with yt-dlp, ffmpeg and deno; a small Node server and a "Run here" panel that runs downloads in the container and streams the log, shows which host folder files are saved to, and lists finished files with download links. `DOWNLOADS_DIR` chooses the host folder.

- "More options" in the generator: video quality and container, playlist mode and items, subtitles (download and embed), SponsorBlock, speed limit, proxy and a download archive. Free-text values are validated; invalid ones are left out of the command and flagged. The container server accepts and validates the same options.
- "Recent" list of copied or run links, stored only in this browser.
- Export and import of settings as JSON (never includes the API key or current link).
- AI Metadata: paste what the site reports (`yt-dlp --dump-single-json`, or just the title) so the model cleans up real data instead of guessing from a link.

- Container: optional sign-in (`AUTH_TOKEN`), `cookies.txt` support, persistent job history (`data` volume) with a "Past runs" list, a progress bar, a confirmation before running a playlist, and a warning when yt-dlp is more than 90 days old. `npm run docker:update` and a weekly CI image check keep yt-dlp current.
- AI Metadata batch mode (up to 10 links).
- "Add to Apple Music after download" checkbox (macOS, audio).

### Added (container UX)
- The page now says whether it is connected to a container (header badge), explains the two ways to use a command (copy to your own terminal, or Run here), tags the Settings that only affect the copied command, and the Help page explains when nothing needs installing.

### Added (demo)
- `npm run build:demo`: a static demo build for hosting (relative paths, no env files read, no AI tab or file export), plus a `claude:search` description in `index.html`.

### Changed (positioning)
- Added a responsible-use notice (page footer and README) and `docs/POSITIONING.md`; wording is now neutral instead of YouTube/music-first (URL placeholder, cookies help text).
- Dropped the Tauri desktop app from the roadmap.

### Fixed
- Cancelling a container job now stops ffmpeg and other child processes too; compose runs an init process to reap them.

### Changed
- The container server is split into `server/app.ts` (testable) and `server/index.ts`, with integration tests against a fake yt-dlp.
- Strict TypeScript, ESLint and Prettier added and enforced in CI.
- The Dark Mode checkbox became a Theme setting (Match system, Vivid, Dark); old settings are migrated.
- Accessibility: labelled fields, keyboard-reachable tooltips and menus, higher text contrast, reduced-motion support.
- Page title, description, theme colour and favicon added; screenshot moved to `docs/`; package metadata filled in; removed the AI Studio `metadata.json`.
- `App.tsx` split into views, a header, a `Checkbox` and a settings hook/module; settings are validated on load and migrated from the old format.
- Paths are remembered per target OS/terminal instead of being overwritten when you switch.
- The Gemini API key is no longer written to the settings blob: it lives for the tab by default, or on the device if "Remember" is ticked.
- Strip URL Parameters now understands YouTube and drops only tracking parameters elsewhere.
- Linux and Git Bash selectable as targets; WSL/Git Bash commands use `/` in output paths.
- Errors and the reset confirmation are shown inline instead of `alert()`/`confirm()`.
- Removed the CDN import map and unused components; `.env.example` uses generic paths.
- Upgraded Vite to 8, @vitejs/plugin-react to 6, Tailwind and Vitest; grouped Dependabot updates; GitHub Actions bumped to v5.
- Generated `yt-dlp` and `ffmpeg` commands are now shell-quoted per terminal (POSIX, cmd, PowerShell); unsafe input is refused with a message. URLs are preceded by `--`.
- The AI Metadata request sends the key in a header and uses a configurable, current model (`gemini-2.5-flash` by default).
- Single `vite.config.ts` (the duplicate `.js` config was removed).

### Fixed
- README Deno install command had stray angle brackets.
- Page went blank when pasting a URL without a `.env.local` (undefined default paths); defaults now fall back to PATH and the current directory, and an error boundary shows errors instead of a blank page.
- Type errors; added `typecheck` and `test` scripts and run them in CI.

### Security
- The Gemini API key is no longer inlined into the bundle or read from `VITE_GEMINI_API_KEY`.

## [0.1.1]

- Initial public version: command generator, Windows/macOS targets, AI metadata assistant, help and settings views.
