# Positioning and distribution

This records a decision so it is not re-litigated from scratch. It is general background, not legal advice; get advice for your own jurisdiction before any commercial or hosted-downloader step.

## Decision

Download Commander is a **free, open-source command builder** that people run themselves. Three ways to use it:

1. **Static page** (the hosted demo, backlog #38, built with `npm run build:demo` and published as a private artifact; the owner decides who can see it): builds the command text only. Nothing is downloaded or stored by the host.
2. **Local dev server** (`npm run dev`): the same, on the user's machine.
3. **Self-hosted container** (`docker compose up`): the user's own machine downloads, using a `yt-dlp` that the *user's* Docker build fetched. Optional sign-in (`AUTH_TOKEN`) exists for anyone who exposes it beyond localhost.

## Why the risk sits where it does

Exposure follows who makes the copy and who distributes the downloading code. A page that only writes a command is documentation-like. A service whose servers download and serve files for users makes the copies itself and takes on takedowns, abuse, platform blocking and the kind of claims that shut down hosted YouTube rippers. Distributing a downloader (or an installer that bundles one) can itself draw circumvention claims, as the 2020 `youtube-dl` repository takedown showed.

## Rules that follow (do not break without new advice)

- **Never run a hosted download service** (our containers downloading for other people). The container is for self-hosting only.
- **Never publish a prebuilt image or installer that contains `yt-dlp` or `ffmpeg`.** The Dockerfile fetches `yt-dlp` at build time, on the user's machine, with a checksum check. Keep it that way.
- **Do not bundle `yt-dlp` in any future desktop app.** If one is ever built, it should tell the user to install `yt-dlp` themselves.
- **Do not charge for the tool** or sell the downloading. Payment processors and app stores generally refuse this category.
- **Keep the framing neutral:** a general `yt-dlp` command builder (it supports many sites, including lecture, news and archive sites), not a music-ripping tool. No marketing around circumventing protections, bypassing paywalls or removing DRM. The responsible-use notice (README and the page footer) must stay.
- No telemetry, accounts or storage of users' links on any hosted copy. The "Recent" list lives only in the browser.

## Live stream of your own playlists

Decided 2026-12-14 by the owner: the container can broadcast a playlist to people who have a secret link, including over the internet. It does not let listeners choose, browse or save files, and it is not a download service. It does send audio to others, which can need a licence: the user is the broadcaster and is told so in the app and README. Listeners can suggest a song (2026-12-15), but nothing is downloaded or played unless the host approves it, and the file stays with the host. Do not add public listing or directory announcement without new advice.

## Options considered

| Option | Verdict |
|--------|---------|
| Static command generator (demo) | Yes. Lowest exposure. |
| Self-hosted container | Yes, as the way to run downloads. User is the operator. |
| Desktop app (Tauri, backlog #36) | Not now. Same legal footing as the container, plus signing, updates and support cost, and app stores refuse downloaders. Revisit only if non-technical users ask, and never bundle `yt-dlp`. |
| Hosted cloud downloader | No. Highest exposure, plus data-centre IP blocking, bandwidth cost and abuse handling. |

## Market note

The space already has free tools (self-hosted web UIs, desktop GUIs). The differentiators here are readable, shell-safe generated commands, per-option guidance and optional AI tagging. This is a good fit for a free open-source project, not a paid product.
