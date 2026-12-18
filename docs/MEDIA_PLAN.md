# Media player, playlists and saved history: options and plan

Status: #50 built (2026-12-11) #51 and #56 (2026-12-13); #52 and #53 built (2026-12-14; no folder memory, and no Library tab: playlists sit under the file list); #54 was built 2026-12-16 (thumbnails followed on 2026-12-17 as #99); #55 was built 2026-12-16 except the opt-in embed preview (built 2026-12-18 as #102). Backlog items #50 to #55 track the phases. Written 2026-12-11.

## Where we start

| Piece | Today |
|-------|-------|
| Files | The container saves to `/downloads` (bind mount). `GET /api/files` lists them and `GET /api/file?path=` sends one as `application/octet-stream` with `Content-Disposition: attachment`, so a browser will download it but not play it. No Range support, so no seeking. |
| History | "Recent": 25 entries of URL, command text and copy/run, in `localStorage` (`dl-commander-history`). No titles, no thumbnails, no options. |
| Job history | Container only: 50 jobs and their last 300 log lines in `/data/jobs.json`. |
| Static page | No file access at all. Copy mode only builds command text. |
| Policy | [POSITIONING.md](POSITIONING.md): no hosted downloader, no proxying or re-hosting of media. Whatever we add must play the user's own files, not stream from sites through our server. |

## Two use cases, two different answers

**Container (self-hosted):** the files already live next to the server, so the server can stream them. This is the natural home for a real player and for playlists that survive browser clears and work from any device that can reach the port.

**Non-container (static page, copy mode, demo):** the page cannot see the downloaded files. The only honest options are the user handing files to the page (picker or drag and drop) or a link-based preview. Playlists here can hold links (and, in Chromium only, remembered file handles).

## Options considered

### A. Player for downloaded files

| Option | Verdict |
|--------|---------|
| **A1. Native `<audio>`/`<video>` plus a small custom UI, served by a new inline streaming endpoint** | **Recommended.** No dependency, small bundle, accessible controls come free, supports Media Session (hardware keys, lock screen). Needs the server to send correct MIME types and `Range` replies. |
| A2. Player library (Video.js, Plyr) | Adds weight and a dependency to track for no feature we need. Revisit only for a feature native elements lack. |
| A3. Hand off to an external server (Jellyfin, Navidrome, Plex) by documenting the mount | Not code, worth a docs paragraph: for a large library those tools do it better. Our player stays a lightweight "listen to what I just downloaded". |
| A4. Open in the OS default player (`file://` or protocol links) | Browsers block it; the container cannot launch host apps. Rejected. |

Format reality for A1: browsers play mp3, m4a/aac, mp4 (h264), webm, ogg/opus and flac. They do not reliably play mkv (yt-dlp's default when merging mismatched streams) or some av1/opus-in-mp4 combinations, and Safari lacks webm/opus support. Plan: detect with `canPlayType`, show the Download link when unsupported, and add a later optional on-demand ffmpeg remux/transcode (ffmpeg is already in the image).

### B. Playing without a container

| Option | Verdict |
|--------|---------|
| **B1. "Open files" picker and drag and drop, played through object URLs** | **Recommended.** Works in every browser, nothing is uploaded, no policy concern. Same player component as the container. |
| **B2. Remember folders with the File System Access API (`showDirectoryPicker`)** | Optional extra for Chromium: keeps handles in IndexedDB so a local-files playlist survives reloads (permission is re-asked). Feature-detected; other browsers fall back to B1. |
| B3. Embedded preview of the pasted link (YouTube iframe and similar) | Useful to confirm "is this the right video" before downloading, but it loads third-party scripts and sends the user's IP and referrer to that site, and only covers sites with embeds. Possible later as an opt-in per-session toggle, off by default; not in the first phases. |
| B4. Proxy or stream the remote media through our server for preview | Rejected: this is the hosted-downloader pattern POSITIONING.md rules out. |

### C. Playlists

Naming first: yt-dlp already has "playlist" (a list on a site). Ours should be called **Playlists** in a **Library** tab, and the yt-dlp meaning stays under "More options". Help text must say the difference.

| Option | Verdict |
|--------|---------|
| **C1. Server-side playlists in the container** (`/data/playlists.json`, atomic write like `jobs.json`) | **Recommended for the container.** Items refer to files by relative path under `/downloads`, so they survive browser clears and are shared by every device. Missing files show as unavailable rather than being dropped. |
| **C2. Browser playlists** (`localStorage`/IndexedDB) | **Recommended for the static page.** Items are links (title and link, played only if the user supplies the file) or, in Chromium, local file handles. |
| C3. Export and import as M3U8 (and JSON) | Cheap and valuable: lets the user take a playlist to another player. Container export uses relative paths. |
| C4. Playlists built from a yt-dlp playlist download ("save this download as a playlist") | Nice small add-on once C1 exists: after a playlist job, offer to create a playlist from the files it produced, in playlist order. |

### D. Saved history of lookups and downloads

Today's "Recent" is a convenience list, not a record. Proposed split:

| Layer | Content | Where |
|-------|---------|-------|
| **Recent** (keep) | Last 25 links used, with "Use again". | Browser. Unchanged. |
| **Lookups** (new, container) | `yt-dlp --dump-single-json --no-download` on a link: title, uploader, duration, thumbnail URL, available formats summary. Shown before downloading; stored with the history entry. In copy mode the existing "paste what the site reports" box feeds the same record. | Server `/data/history.json`; browser for copy mode. |
| **Saved** (new) | User pins an entry (favourite) so it is kept past the 25 limit; entry also stores a snapshot of the options used (quality, container, playlist mode, subtitles, no paths or secrets) so "Use again" restores the same options. | Same stores. |
| **Library** (new, container) | Downloaded files joined to the job and lookup that produced them: title, duration, size, date. Search and sort. | Derived from `/api/files` plus a sidecar index. |

Privacy: links can be sensitive. History stays local or on the user's own container, never sent anywhere; add a setting "Keep history" (default on, as today) and "Clear all", and keep history out of settings export unless the user asks for it.

## Recommended design

1. **Streaming endpoint.** `GET /api/media?path=` (or a flag on `/api/file`): same `realpath` containment check, allow-list of media extensions only, explicit `Content-Type`, `Accept-Ranges`, `206` replies for `Range`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Disposition: inline` only for the allow-list (everything else stays attachment). Auth is the existing cookie (SameSite=Strict works for media elements). HEAD support.
2. **One `Player` component** taking a source (URL string) and metadata, used by both modes. Controls: play/pause, seek, volume, speed, previous/next, shuffle, repeat, queue view. Audio and video share it.
3. **Mini-player bar in `App`** so playback continues while switching tabs; Media Session API for hardware keys and OS now-playing; remember position per item (resume).
4. **Library tab** (new). Container: the file list moves out of `RunPanel` into it (with search, play, add to playlist; delete is the open item from #42). Static page: shows "Open files" and local playlists.
5. **State.** A `lib/playlists.ts` of pure helpers (add, remove, move, parse, M3U8 build/parse) with unit tests, and a storage adapter interface with two implementations (server API and browser), so UI code does not care which mode it is in. Mode comes from the existing `health` result.
6. **Demo build.** Includes the local-files player and browser playlists (no network, no file leaves the page); hides everything that needs the container, as it already does for Run here.

## Security notes

- The new endpoint is the first one that serves file content inline from the same origin as the app. A file named `x.html` or `x.svg` in `/downloads` must never be rendered. The extension allow-list, forced `Content-Type`, `nosniff` and CSP `sandbox` are mandatory, with tests that an HTML file is refused or sent as an attachment.
- Playing from another device means exposing the port. Document that `AUTH_TOKEN` is required first and the compose port line must be changed deliberately; keep the default at 127.0.0.1.
- No new server dependency: Range handling is about 30 lines on `node:fs`.

## Phases

| # | Phase | Size | Delivers |
|---|-------|------|----------|
| 50 | Inline streaming endpoint plus basic play button in the file list | M | Container: click a downloaded file and it plays, seeking works. Tests for ranges, containment and the HTML refusal. |
| 51 | Mini-player, queue, Media Session, resume | M | Playback survives tab changes; keyboard and OS media keys. |
| 52 | Local-file player for non-container (picker, drop, optional folder memory) | M | Same player on the static page and the demo. |
| 53 | Playlists (container server-side, browser local), M3U8 export/import, "playlist from this download" | M | Library tab with playlists. |
| 54 | Lookups and saved history: `--dump-single-json`, titles and thumbnails, pin, option snapshots, "Keep history" setting | M | Richer history and Library listing. |
| 56 | Cover art and tag editing (added after #51) | M | Tags are read and written per file on demand; still no scanning or database, so the lightweight decision holds. |
| 55 | Extras, each optional: ffmpeg remux for unsupported formats, cover art and thumbnails, delete files, opt-in embed preview | L | Decided after 50 to 54 are used. |

Order: 50, 51 and 52 can ship independently; 53 needs the player; 54 can run in parallel with 53 and improves it.

## Decisions needed

1. **Scope of the container library: decided 2026-12-11, lightweight player.** No scanning, tag database or artist/album browsing. Heavy users mount the same downloads folder into Jellyfin or Navidrome (add a short docs paragraph with #50). The streaming endpoint and playlist storage are the same either way, so a scanner can be added later without rework.
2. **Embed preview (B3):** allow an opt-in "preview this link" using the site's own embed, or never? Recommend later and opt-in only.
3. **Where history lives for container users:** server (shared across devices, recommended) or browser only (simplest, today's behaviour)?
4. **Audio-only first?** Most use is music; shipping audio (51 without video) first would trim scope. Video comes almost free with native elements, so recommend both.
